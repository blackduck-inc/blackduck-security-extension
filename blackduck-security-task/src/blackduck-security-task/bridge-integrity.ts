// Copyright (c) 2026 Black Duck Software Inc. All rights reserved worldwide.

import * as crypto from "crypto";
import * as fs from "fs";
import * as path from "path";
import * as constants from "./application-constant";

/**
 * Three-stage, fail-closed integrity verification for a Bridge CLI bundle (per the
 * Plugin Integrity Checks spike):
 *
 *  CHECK 1 (before extraction): verify the detached ECDSA P-256 / SHA-256 signature
 *          over the downloaded ZIP bytes, using the hardcoded Bridge public key.
 *  CHECK 2 (after extraction):  verify every file listed in manifest.json (SHA-256),
 *          and reject any file on disk that the manifest does not list.
 *  CHECK 3 (before each run):   re-verify the Bridge executable's SHA-256 against the manifest.
 *
 * Assumptions to confirm with Bridge's published format:
 *  - Signature file is "<zip>.sig" next to the ZIP, DER-encoded ECDSA P-256 over SHA-256.
 *  - manifest.json is at the bundle root, shaped { files: [{ path, sha256 }] }, paths relative to the root.
 */

export interface BridgeManifestFile {
  path: string;
  sha256: string;
}

export interface BridgeManifest {
  files: BridgeManifestFile[];
}

export class BridgeIntegrityError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "BridgeIntegrityError";
  }
}

export function getSignaturePathForArchive(zipPath: string): string {
  return zipPath.concat(constants.BRIDGE_SIGNATURE_FILE_EXTENSION);
}

/**
 * CHECK 1: verifies the archive's detached signature. Must run before the ZIP is extracted.
 */
export function verifyArchiveSignature(
  zipPath: string,
  signaturePath: string,
  publicKeyPem: string,
): void {
  if (!publicKeyPem) {
    // No trusted key configured: never accept an archive.
    throw new BridgeIntegrityError(constants.BRIDGE_INTEGRITY_SIGNATURE_ERROR);
  }
  if (!fs.existsSync(zipPath) || !fs.existsSync(signaturePath)) {
    throw new BridgeIntegrityError(constants.BRIDGE_INTEGRITY_MISSING_ERROR);
  }
  let valid = false;
  try {
    const key = crypto.createPublicKey(publicKeyPem);
    valid = crypto.verify(
      "sha256",
      fs.readFileSync(zipPath),
      { key, dsaEncoding: "der" },
      fs.readFileSync(signaturePath),
    );
  } catch {
    valid = false;
  }
  if (!valid) {
    throw new BridgeIntegrityError(constants.BRIDGE_INTEGRITY_SIGNATURE_ERROR);
  }
}

/**
 * Parses and structurally validates manifest.json. Rejects absolute paths and path traversal.
 */
export function parseManifest(manifestBytes: Buffer): BridgeManifest {
  let parsed: unknown;
  try {
    parsed = JSON.parse(manifestBytes.toString("utf8"));
  } catch {
    throw new BridgeIntegrityError(constants.BRIDGE_INTEGRITY_MANIFEST_ERROR);
  }

  const files = (parsed as BridgeManifest | null)?.files;
  if (!Array.isArray(files) || files.length === 0) {
    throw new BridgeIntegrityError(constants.BRIDGE_INTEGRITY_MANIFEST_ERROR);
  }

  for (const entry of files) {
    if (
      typeof entry?.path !== "string" ||
      typeof entry?.sha256 !== "string" ||
      !/^[a-fA-F0-9]{64}$/.test(entry.sha256) ||
      path.isAbsolute(entry.path) ||
      entry.path.split(/[\\/]/).includes("..")
    ) {
      throw new BridgeIntegrityError(constants.BRIDGE_INTEGRITY_MANIFEST_ERROR);
    }
  }
  return parsed as BridgeManifest;
}

/**
 * CHECK 2: verifies extracted files against manifest.json. Reports every problem together.
 * The manifest itself is exempt from the "no extra files" rule.
 */
export function verifyExtractedFiles(bundleDir: string): BridgeManifest {
  const manifestPath = path.join(
    bundleDir,
    constants.BRIDGE_MANIFEST_FILE_NAME,
  );
  if (!fs.existsSync(manifestPath)) {
    throw new BridgeIntegrityError(constants.BRIDGE_INTEGRITY_MISSING_ERROR);
  }
  const manifest = parseManifest(fs.readFileSync(manifestPath));

  const problems: string[] = [];
  const listed = new Set<string>([constants.BRIDGE_MANIFEST_FILE_NAME]);

  for (const entry of manifest.files) {
    const normalized = path.normalize(entry.path);
    listed.add(normalized);
    const fullPath = path.join(bundleDir, normalized);
    if (!fs.existsSync(fullPath)) {
      problems.push(`missing: ${entry.path}`);
    } else if (sha256File(fullPath) !== entry.sha256.toLowerCase()) {
      problems.push(`hash mismatch: ${entry.path}`);
    }
  }

  for (const found of walkFiles(bundleDir)) {
    const rel = path.relative(bundleDir, found);
    if (!listed.has(rel)) {
      problems.push(`unexpected file: ${rel}`);
    }
  }

  if (problems.length > 0) {
    throw new BridgeIntegrityError(
      `${constants.BRIDGE_INTEGRITY_FILES_ERROR} ${problems.join("; ")}`,
    );
  }
  return manifest;
}

/**
 * CHECK 3: re-verifies the executable right before it is run, against its manifest entry.
 */
export function verifyExecutableBeforeRun(
  bundleDir: string,
  executableRelPath: string,
): void {
  const manifestPath = path.join(
    bundleDir,
    constants.BRIDGE_MANIFEST_FILE_NAME,
  );
  if (!fs.existsSync(manifestPath)) {
    throw new BridgeIntegrityError(constants.BRIDGE_INTEGRITY_MISSING_ERROR);
  }
  const manifest = parseManifest(fs.readFileSync(manifestPath));
  const normalized = path.normalize(executableRelPath);
  const entry = manifest.files.find(
    (f) => path.normalize(f.path) === normalized,
  );
  const fullPath = path.join(bundleDir, normalized);

  if (!entry || !fs.existsSync(fullPath)) {
    throw new BridgeIntegrityError(
      `${constants.BRIDGE_INTEGRITY_EXECUTABLE_ERROR} ${executableRelPath} is not present in the manifest.`,
    );
  }
  if (sha256File(fullPath) !== entry.sha256.toLowerCase()) {
    throw new BridgeIntegrityError(
      `${constants.BRIDGE_INTEGRITY_EXECUTABLE_ERROR} hash mismatch for ${executableRelPath}.`,
    );
  }
}

/**
 * Runs the pre-extraction and post-extraction stages in the spec's order. The extractor is
 * only called if CHECK 1 passes, so nothing is unpacked from an unverified archive.
 */
export async function verifyAndExtractBridgeBundle(
  zipPath: string,
  extractDir: string,
  publicKeyPem: string,
  extract: (zipPath: string, destDir: string) => Promise<void>,
): Promise<BridgeManifest> {
  verifyArchiveSignature(
    zipPath,
    getSignaturePathForArchive(zipPath),
    publicKeyPem,
  );
  await extract(zipPath, extractDir);
  return verifyExtractedFiles(extractDir);
}

export function sha256File(filePath: string): string {
  return crypto
    .createHash("sha256")
    .update(fs.readFileSync(filePath))
    .digest("hex");
}

function walkFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkFiles(full));
    } else if (entry.isFile()) {
      results.push(full);
    }
  }
  return results;
}
