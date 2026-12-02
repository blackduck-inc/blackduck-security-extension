// Copyright (c) 2026 Black Duck Software Inc. All rights reserved worldwide.

import { expect } from "chai";
import * as crypto from "crypto";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import * as constants from "../../../src/blackduck-security-task/application-constant";
import {
  BridgeIntegrityError,
  getSignaturePathForArchive,
  parseManifest,
  sha256File,
  verifyAndExtractBridgeBundle,
  verifyArchiveSignature,
  verifyExecutableBeforeRun,
  verifyExtractedFiles,
} from "../../../src/blackduck-security-task/bridge-integrity";

describe("bridge-integrity", () => {
  let tmpRoot: string;
  let zipPath: string;
  let extractDir: string;
  let publicKeyPem: string;
  let privateKey: crypto.KeyObject;

  function signFile(filePath: string, key: crypto.KeyObject = privateKey): void {
    fs.writeFileSync(
      getSignaturePathForArchive(filePath),
      crypto.sign("sha256", fs.readFileSync(filePath), { key, dsaEncoding: "der" }),
    );
  }

  function writeFiles(dir: string, files: Record<string, string>): void {
    for (const [rel, content] of Object.entries(files)) {
      const full = path.join(dir, rel);
      fs.mkdirSync(path.dirname(full), { recursive: true });
      fs.writeFileSync(full, content);
    }
  }

  // Writes manifest.json listing the given files, hashed from their current contents.
  function writeManifest(dir: string, rels: string[]): void {
    const manifest = {
      files: rels.map((rel) => ({ path: rel, sha256: sha256File(path.join(dir, rel)) })),
    };
    fs.writeFileSync(path.join(dir, constants.BRIDGE_MANIFEST_FILE_NAME), JSON.stringify(manifest));
  }

  // Builds a bundle, zips it via a stub, signs the zip, and returns the relative file list.
  function buildSignedArchive(files: Record<string, string>): void {
    const staging = path.join(tmpRoot, "staging");
    fs.mkdirSync(staging);
    writeFiles(staging, files);
    writeManifest(staging, Object.keys(files));
    // The "archive" is the JSON of the staged tree; extraction in these tests is a stub that
    // reconstructs it. Only the bytes matter for signature checks.
    fs.writeFileSync(zipPath, JSON.stringify({ files, manifest: fs.readFileSync(path.join(staging, constants.BRIDGE_MANIFEST_FILE_NAME), "utf8") }));
    signFile(zipPath);
  }

  // Test extractor: unpacks the JSON stub produced by buildSignedArchive.
  async function stubExtract(archive: string, destDir: string): Promise<void> {
    const parsed = JSON.parse(fs.readFileSync(archive, "utf8"));
    writeFiles(destDir, parsed.files);
    fs.writeFileSync(path.join(destDir, constants.BRIDGE_MANIFEST_FILE_NAME), parsed.manifest);
  }

  beforeEach(() => {
    tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "bridge-integrity-"));
    zipPath = path.join(tmpRoot, "bridge-cli-bundle.zip");
    extractDir = path.join(tmpRoot, "extracted");
    fs.mkdirSync(extractDir);
    const pair = crypto.generateKeyPairSync("ec", { namedCurve: "P-256" });
    privateKey = pair.privateKey;
    publicKeyPem = pair.publicKey.export({ type: "spki", format: "pem" }) as string;
  });

  afterEach(() => {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  });

  describe("CHECK 1: verifyArchiveSignature", () => {
    it("passes for an archive signed with the trusted key", () => {
      buildSignedArchive({ "bridge-cli": "binary" });
      expect(() =>
        verifyArchiveSignature(zipPath, getSignaturePathForArchive(zipPath), publicKeyPem),
      ).to.not.throw();
    });

    it("rejects an archive modified after signing", () => {
      buildSignedArchive({ "bridge-cli": "binary" });
      fs.appendFileSync(zipPath, "tampered");
      expect(() =>
        verifyArchiveSignature(zipPath, getSignaturePathForArchive(zipPath), publicKeyPem),
      ).to.throw(BridgeIntegrityError, constants.BRIDGE_INTEGRITY_SIGNATURE_ERROR);
    });

    it("rejects an archive signed with an untrusted key", () => {
      buildSignedArchive({ "bridge-cli": "binary" });
      const other = crypto.generateKeyPairSync("ec", { namedCurve: "P-256" });
      signFile(zipPath, other.privateKey);
      expect(() =>
        verifyArchiveSignature(zipPath, getSignaturePathForArchive(zipPath), publicKeyPem),
      ).to.throw(BridgeIntegrityError, constants.BRIDGE_INTEGRITY_SIGNATURE_ERROR);
    });

    it("fails closed when the signature file is missing", () => {
      buildSignedArchive({ "bridge-cli": "binary" });
      fs.rmSync(getSignaturePathForArchive(zipPath));
      expect(() =>
        verifyArchiveSignature(zipPath, getSignaturePathForArchive(zipPath), publicKeyPem),
      ).to.throw(BridgeIntegrityError, constants.BRIDGE_INTEGRITY_MISSING_ERROR);
    });

    it("fails closed on a malformed public key", () => {
      buildSignedArchive({ "bridge-cli": "binary" });
      expect(() =>
        verifyArchiveSignature(zipPath, getSignaturePathForArchive(zipPath), "not a pem"),
      ).to.throw(BridgeIntegrityError, constants.BRIDGE_INTEGRITY_SIGNATURE_ERROR);
    });
  });

  describe("parseManifest", () => {
    it("rejects invalid JSON", () => {
      expect(() => parseManifest(Buffer.from("{oops"))).to.throw(
        BridgeIntegrityError,
        constants.BRIDGE_INTEGRITY_MANIFEST_ERROR,
      );
    });

    it("rejects an empty file list", () => {
      expect(() => parseManifest(Buffer.from('{"files":[]}'))).to.throw(BridgeIntegrityError);
    });

    it("rejects a non-hex hash", () => {
      const bad = Buffer.from(JSON.stringify({ files: [{ path: "a", sha256: "xyz" }] }));
      expect(() => parseManifest(bad)).to.throw(BridgeIntegrityError);
    });

    it("rejects absolute paths", () => {
      const bad = Buffer.from(
        JSON.stringify({ files: [{ path: path.resolve("/etc/passwd"), sha256: "a".repeat(64) }] }),
      );
      expect(() => parseManifest(bad)).to.throw(BridgeIntegrityError);
    });

    it("rejects path traversal", () => {
      const bad = Buffer.from(
        JSON.stringify({ files: [{ path: "../outside", sha256: "a".repeat(64) }] }),
      );
      expect(() => parseManifest(bad)).to.throw(BridgeIntegrityError);
    });
  });

  describe("CHECK 2: verifyExtractedFiles", () => {
    it("passes when every listed file matches and nothing extra exists", () => {
      writeFiles(extractDir, { "bridge-cli": "binary", "adapters/a.json": "{}" });
      writeManifest(extractDir, ["bridge-cli", "adapters/a.json"]);
      expect(() => verifyExtractedFiles(extractDir)).to.not.throw();
    });

    it("fails when a file's content changed", () => {
      writeFiles(extractDir, { "bridge-cli": "binary" });
      writeManifest(extractDir, ["bridge-cli"]);
      fs.writeFileSync(path.join(extractDir, "bridge-cli"), "tampered");
      expect(() => verifyExtractedFiles(extractDir)).to.throw(/hash mismatch: bridge-cli/);
    });

    it("fails when a listed file is missing", () => {
      writeFiles(extractDir, { "bridge-cli": "binary" });
      writeManifest(extractDir, ["bridge-cli"]);
      fs.rmSync(path.join(extractDir, "bridge-cli"));
      expect(() => verifyExtractedFiles(extractDir)).to.throw(/missing: bridge-cli/);
    });

    it("fails on an extra file not in the manifest", () => {
      writeFiles(extractDir, { "bridge-cli": "binary" });
      writeManifest(extractDir, ["bridge-cli"]);
      writeFiles(extractDir, { "injected.sh": "evil" });
      expect(() => verifyExtractedFiles(extractDir)).to.throw(/unexpected file: injected.sh/);
    });

    it("reports every problem in one error", () => {
      writeFiles(extractDir, { "a.txt": "one", "b.txt": "two" });
      writeManifest(extractDir, ["a.txt", "b.txt"]);
      fs.writeFileSync(path.join(extractDir, "a.txt"), "changed");
      writeFiles(extractDir, { "extra.txt": "x" });
      try {
        verifyExtractedFiles(extractDir);
        expect.fail("expected verification to fail");
      } catch (err) {
        const msg = (err as Error).message;
        expect(msg).to.contain("hash mismatch: a.txt");
        expect(msg).to.contain("unexpected file: extra.txt");
      }
    });

    it("fails closed when manifest.json is missing", () => {
      writeFiles(extractDir, { "bridge-cli": "binary" });
      expect(() => verifyExtractedFiles(extractDir)).to.throw(
        BridgeIntegrityError,
        constants.BRIDGE_INTEGRITY_MISSING_ERROR,
      );
    });
  });

  describe("CHECK 3: verifyExecutableBeforeRun", () => {
    it("passes when the executable matches its manifest entry", () => {
      writeFiles(extractDir, { "bridge-cli": "binary" });
      writeManifest(extractDir, ["bridge-cli"]);
      expect(() => verifyExecutableBeforeRun(extractDir, "bridge-cli")).to.not.throw();
    });

    it("fails when the executable was replaced after extraction", () => {
      writeFiles(extractDir, { "bridge-cli": "binary" });
      writeManifest(extractDir, ["bridge-cli"]);
      fs.writeFileSync(path.join(extractDir, "bridge-cli"), "malware");
      expect(() => verifyExecutableBeforeRun(extractDir, "bridge-cli")).to.throw(
        BridgeIntegrityError,
        /hash mismatch for bridge-cli/,
      );
    });

    it("fails when the executable is not in the manifest", () => {
      writeFiles(extractDir, { "bridge-cli": "binary", "other": "x" });
      writeManifest(extractDir, ["other"]);
      expect(() => verifyExecutableBeforeRun(extractDir, "bridge-cli")).to.throw(
        BridgeIntegrityError,
        /not present in the manifest/,
      );
    });
  });

  describe("verifyAndExtractBridgeBundle (full pipeline order)", () => {
    it("verifies, extracts, and returns the manifest for a good archive", async () => {
      buildSignedArchive({ "bridge-cli": "binary" });
      const manifest = await verifyAndExtractBridgeBundle(
        zipPath,
        extractDir,
        publicKeyPem,
        stubExtract,
      );
      expect(manifest.files).to.have.length(1);
      expect(fs.existsSync(path.join(extractDir, "bridge-cli"))).to.equal(true);
    });

    it("never calls the extractor when CHECK 1 fails", async () => {
      buildSignedArchive({ "bridge-cli": "binary" });
      fs.appendFileSync(zipPath, "tampered");
      let extractorCalled = false;
      try {
        await verifyAndExtractBridgeBundle(zipPath, extractDir, publicKeyPem, async () => {
          extractorCalled = true;
        });
        expect.fail("expected CHECK 1 to fail");
      } catch (err) {
        expect(err).to.be.instanceOf(BridgeIntegrityError);
      }
      expect(extractorCalled).to.equal(false);
    });
  });
});
