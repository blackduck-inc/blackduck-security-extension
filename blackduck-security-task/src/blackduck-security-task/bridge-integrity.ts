// Copyright (c) 2026 Black Duck Software Inc. All rights reserved worldwide.

import * as crypto from "crypto";
import * as fs from "fs";
import * as path from "path";
import * as constants from "./application-constant";
import { ErrorCode } from "./enum/ErrorCodes";

export interface BridgeManifestFile {
  path: string;
  sha256: string;
}

export interface BridgeManifest {
  files: BridgeManifestFile[];
}

export class BridgeIntegrityError extends Error {
  constructor(message: string) {
    super(
      message
        .concat(constants.SPACE)
        .concat(ErrorCode.FEDRAMP_BRIDGE_INTEGRITY_FAILED.toString()),
    );
    this.name = "BridgeIntegrityError";
    Object.setPrototypeOf(this, BridgeIntegrityError.prototype);
  }
}

export function getSignaturePathForArchive(zipPath: string): string {
  return zipPath.concat(constants.BRIDGE_SIGNATURE_FILE_EXTENSION);
}

export function verifyArchiveSignature(
  zipPath: string,
  signaturePath: string,
  publicKeyPem: string,
): void {
  if (!publicKeyPem.trim()) {
    throw new BridgeIntegrityError(
      constants.BRIDGE_INTEGRITY_PUBLIC_KEY_MISSING_ERROR,
    );
  }
  if (!fs.existsSync(zipPath) || !fs.existsSync(signaturePath)) {
    throw new BridgeIntegrityError(constants.BRIDGE_INTEGRITY_MISSING_ERROR);
  }

  let valid = false;
  try {
    const key = getTrustedSigningKey(publicKeyPem);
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

export function parseManifest(manifestBytes: Buffer): BridgeManifest {
  let parsed: unknown;
  try {
    parsed = JSON.parse(manifestBytes.toString("utf8"));
  } catch {
    throw new BridgeIntegrityError(constants.BRIDGE_INTEGRITY_MANIFEST_ERROR);
  }

  if (
    typeof parsed !== "object" ||
    parsed === null ||
    !("files" in parsed) ||
    !Array.isArray(parsed.files) ||
    parsed.files.length === 0
  ) {
    throw new BridgeIntegrityError(constants.BRIDGE_INTEGRITY_MANIFEST_ERROR);
  }

  const seenPaths = new Set<string>();
  const files: BridgeManifestFile[] = [];
  for (const entry of parsed.files) {
    if (
      typeof entry !== "object" ||
      entry === null ||
      !("path" in entry) ||
      !("sha256" in entry) ||
      typeof entry.path !== "string" ||
      typeof entry.sha256 !== "string" ||
      !/^[a-fA-F0-9]{64}$/.test(entry.sha256)
    ) {
      throw new BridgeIntegrityError(constants.BRIDGE_INTEGRITY_MANIFEST_ERROR);
    }

    const normalizedPath = normalizeManifestPath(entry.path);
    if (
      normalizedPath === path.normalize(constants.BRIDGE_MANIFEST_FILE_NAME) ||
      normalizedPath ===
        path.normalize(
          constants.BRIDGE_MANIFEST_FILE_NAME.concat(
            constants.BRIDGE_SIGNATURE_FILE_EXTENSION,
          ),
        )
    ) {
      throw new BridgeIntegrityError(constants.BRIDGE_INTEGRITY_MANIFEST_ERROR);
    }
    const duplicateKey =
      process.platform === "win32"
        ? normalizedPath.toLowerCase()
        : normalizedPath;
    if (seenPaths.has(duplicateKey)) {
      throw new BridgeIntegrityError(constants.BRIDGE_INTEGRITY_MANIFEST_ERROR);
    }
    seenPaths.add(duplicateKey);
    files.push({ path: normalizedPath, sha256: entry.sha256 });
  }

  return { files };
}

export function verifyExtractedFiles(
  bundleDir: string,
  publicKeyPem = constants.BRIDGE_CLI_SIGNING_PUBLIC_KEY_PEM,
): BridgeManifest {
  const manifestPath = path.join(
    bundleDir,
    constants.BRIDGE_MANIFEST_FILE_NAME,
  );
  const manifestSignaturePath = getSignaturePathForArchive(manifestPath);
  if (!fs.existsSync(manifestPath) || !fs.existsSync(manifestSignaturePath)) {
    throw new BridgeIntegrityError(constants.BRIDGE_INTEGRITY_MISSING_ERROR);
  }
  const manifestBytes = fs.readFileSync(manifestPath);
  verifyDetachedSignature(manifestBytes, manifestSignaturePath, publicKeyPem);
  const manifest = parseManifest(manifestBytes);

  const manifestRelPath = constants.BRIDGE_MANIFEST_FILE_NAME;
  const signatureRelPath = path.basename(manifestSignaturePath);
  const normalizeComparisonPath = (filePath: string): string =>
    process.platform === "win32" ? filePath.toLowerCase() : filePath;
  const allowedPaths = new Set<string>([
    normalizeComparisonPath(manifestRelPath),
    normalizeComparisonPath(signatureRelPath),
  ]);
  const problems: string[] = [];

  for (const entry of manifest.files) {
    const normalized = path.normalize(entry.path);
    allowedPaths.add(normalizeComparisonPath(normalized));
    const fullPath = resolveBundlePath(bundleDir, normalized);
    if (!isRegularFile(fullPath)) {
      problems.push(`missing: ${entry.path}`);
    } else if (sha256File(fullPath) !== entry.sha256.toLowerCase()) {
      problems.push(`hash mismatch: ${entry.path}`);
    }
  }

  for (const found of walkFiles(bundleDir)) {
    const relativePath = path.relative(bundleDir, found);
    const comparisonPath = normalizeComparisonPath(relativePath);
    if (!allowedPaths.has(comparisonPath)) {
      problems.push(`unexpected file: ${relativePath}`);
    }
  }

  if (problems.length > 0) {
    throw new BridgeIntegrityError(
      `${constants.BRIDGE_INTEGRITY_FILES_ERROR} ${problems.join("; ")}`,
    );
  }
  return manifest;
}

export function verifyExecutableBeforeRun(
  bundleDir: string,
  executableRelPath: string,
  publicKeyPem = constants.BRIDGE_CLI_SIGNING_PUBLIC_KEY_PEM,
): void {
  const manifestPath = path.join(
    bundleDir,
    constants.BRIDGE_MANIFEST_FILE_NAME,
  );
  const manifestSignaturePath = getSignaturePathForArchive(manifestPath);
  if (!fs.existsSync(manifestPath) || !fs.existsSync(manifestSignaturePath)) {
    throw new BridgeIntegrityError(constants.BRIDGE_INTEGRITY_MISSING_ERROR);
  }
  const manifestBytes = fs.readFileSync(manifestPath);
  verifyDetachedSignature(manifestBytes, manifestSignaturePath, publicKeyPem);
  const manifest = parseManifest(manifestBytes);
  const normalizedExecutablePath = normalizeManifestPath(executableRelPath);
  const entry = manifest.files.find(
    (file) =>
      path.normalize(file.path) === path.normalize(normalizedExecutablePath),
  );
  const executablePath = resolveBundlePath(bundleDir, normalizedExecutablePath);

  if (!entry || !isRegularFile(executablePath)) {
    throw new BridgeIntegrityError(
      `${constants.BRIDGE_INTEGRITY_EXECUTABLE_ERROR} ${executableRelPath} is not present in the signed manifest.`,
    );
  }
  if (sha256File(executablePath) !== entry.sha256.toLowerCase()) {
    throw new BridgeIntegrityError(
      `${constants.BRIDGE_INTEGRITY_EXECUTABLE_ERROR} hash mismatch for ${executableRelPath}.`,
    );
  }
}

export async function verifyAndExtractBridgeBundle(
  zipPath: string,
  extractDir: string,
  publicKeyPem: string,
  extract: (zipPath: string, destDir: string) => Promise<string | void>,
): Promise<BridgeManifest> {
  verifyArchiveSignature(
    zipPath,
    getSignaturePathForArchive(zipPath),
    publicKeyPem,
  );
  const bundleDir = (await extract(zipPath, extractDir)) || extractDir;
  return verifyExtractedFiles(bundleDir, publicKeyPem);
}

export function sha256File(filePath: string): string {
  return crypto
    .createHash("sha256")
    .update(fs.readFileSync(filePath))
    .digest("hex");
}

function verifyDetachedSignature(
  signedBytes: Buffer,
  signaturePath: string,
  publicKeyPem: string,
): void {
  if (!publicKeyPem.trim()) {
    throw new BridgeIntegrityError(
      constants.BRIDGE_INTEGRITY_PUBLIC_KEY_MISSING_ERROR,
    );
  }
  if (!fs.existsSync(signaturePath)) {
    throw new BridgeIntegrityError(constants.BRIDGE_INTEGRITY_MISSING_ERROR);
  }
  let valid = false;
  try {
    valid = crypto.verify(
      "sha256",
      signedBytes,
      { key: getTrustedSigningKey(publicKeyPem), dsaEncoding: "der" },
      fs.readFileSync(signaturePath),
    );
  } catch {
    valid = false;
  }
  if (!valid) {
    throw new BridgeIntegrityError(constants.BRIDGE_INTEGRITY_SIGNATURE_ERROR);
  }
}

function getTrustedSigningKey(publicKeyPem: string): crypto.KeyObject {
  const key = crypto.createPublicKey(publicKeyPem);
  if (
    key.asymmetricKeyType !== "ec" ||
    key.asymmetricKeyDetails?.namedCurve !== "prime256v1"
  ) {
    throw new Error("Expected an ECDSA P-256 signing key");
  }
  return key;
}

function normalizeManifestPath(filePath: string): string {
  const normalizedSeparators = filePath.replace(/\\/g, "/");
  const components = normalizedSeparators.split("/");
  if (
    normalizedSeparators.length === 0 ||
    normalizedSeparators.includes("\0") ||
    normalizedSeparators.startsWith("/") ||
    /^[a-zA-Z]:/.test(normalizedSeparators) ||
    components.some(
      (component) =>
        component.length === 0 || component === "." || component === "..",
    )
  ) {
    throw new BridgeIntegrityError(constants.BRIDGE_INTEGRITY_MANIFEST_ERROR);
  }
  return path.normalize(normalizedSeparators);
}

function resolveBundlePath(bundleDir: string, relativePath: string): string {
  const bundleRoot = path.resolve(bundleDir);
  const resolvedPath = path.resolve(bundleRoot, relativePath);
  const relativeToRoot = path.relative(bundleRoot, resolvedPath);
  if (
    relativeToRoot.length === 0 ||
    relativeToRoot === ".." ||
    relativeToRoot.startsWith(`..${path.sep}`) ||
    path.isAbsolute(relativeToRoot)
  ) {
    throw new BridgeIntegrityError(constants.BRIDGE_INTEGRITY_MANIFEST_ERROR);
  }
  return resolvedPath;
}

function isRegularFile(filePath: string): boolean {
  try {
    return fs.lstatSync(filePath).isFile();
  } catch {
    return false;
  }
}

function walkFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isSymbolicLink()) {
      throw new BridgeIntegrityError(
        `${constants.BRIDGE_INTEGRITY_FILES_ERROR} symbolic links are not allowed`,
      );
    }
    if (entry.isDirectory()) {
      results.push(...walkFiles(fullPath));
    } else if (entry.isFile()) {
      results.push(fullPath);
    } else {
      throw new BridgeIntegrityError(
        `${constants.BRIDGE_INTEGRITY_FILES_ERROR} unsupported filesystem entry`,
      );
    }
  }
  return results;
}
