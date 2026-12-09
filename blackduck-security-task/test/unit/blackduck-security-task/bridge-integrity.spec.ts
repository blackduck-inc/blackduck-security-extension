// Copyright (c) 2026 Black Duck Software Inc. All rights reserved worldwide.

import { expect } from "chai";
import * as crypto from "crypto";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import * as sinon from "sinon";
import * as taskLib from "azure-pipelines-task-lib/task";
import * as constants from "../../../src/blackduck-security-task/application-constant";
import * as inputs from "../../../src/blackduck-security-task/input";
import * as bridgeIntegrity from "../../../src/blackduck-security-task/bridge-integrity";
import { BridgeCli } from "../../../src/blackduck-security-task/bridge-cli";
import {
  BridgeIntegrityError,
  getSignaturePathForArchive,
  parseManifest,
  sha256File,
  verifyAndExtractBridgeBundle,
  verifyArchiveSignature,
  verifyExecutableBeforeRun,
} from "../../../src/blackduck-security-task/bridge-integrity";

describe("Bridge CLI integrity verification", () => {
  let tempDir: string;
  let bundleDir: string;
  let archivePath: string;
  let publicKeyPem: string;
  let privateKey: crypto.KeyObject;

  function signFile(filePath: string, signaturePath: string): void {
    const signature = crypto.sign("sha256", fs.readFileSync(filePath), {
      key: privateKey,
      dsaEncoding: "der",
    });
    fs.writeFileSync(signaturePath, signature);
  }

  function writeSignedManifest(includeAdapter = false): void {
    const executablePath = path.join(bundleDir, "bin", "bridge-cli");
    fs.mkdirSync(path.dirname(executablePath), { recursive: true });
    fs.writeFileSync(executablePath, "test bridge executable");
    const files = [
      {
        path: "bin/bridge-cli",
        sha256: sha256File(executablePath),
      },
    ];
    if (includeAdapter) {
      const adapterPath = path.join(bundleDir, "adapters", "test-adapter");
      fs.mkdirSync(path.dirname(adapterPath), { recursive: true });
      fs.writeFileSync(adapterPath, "test adapter executable");
      files.push({
        path: "adapters/test-adapter",
        sha256: sha256File(adapterPath),
      });
    }
    const manifestPath = path.join(
      bundleDir,
      constants.BRIDGE_MANIFEST_FILE_NAME,
    );
    fs.writeFileSync(manifestPath, JSON.stringify({ files }));
    signFile(manifestPath, getSignaturePathForArchive(manifestPath));
  }

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "bridge-integrity-test-"));
    bundleDir = path.join(tempDir, "bundle");
    archivePath = path.join(tempDir, "bridge.zip");
    fs.writeFileSync(archivePath, "offline archive fixture");
    const keyPair = crypto.generateKeyPairSync("ec", {
      namedCurve: "prime256v1",
    });
    privateKey = keyPair.privateKey;
    publicKeyPem = keyPair.publicKey.export({
      type: "spki",
      format: "pem",
    }) as string;
    signFile(archivePath, getSignaturePathForArchive(archivePath));
  });

  afterEach(() => {
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it("verifies the signed archive before extraction", async () => {
    let extractionRan = false;
    const extractedDir = await verifyAndExtractBridgeBundle(
      archivePath,
      bundleDir,
      publicKeyPem,
      async (_zipPath, extractDir) => {
        extractionRan = true;
        fs.mkdirSync(extractDir, { recursive: true });
        bundleDir = extractDir;
        writeSignedManifest();
        return extractDir;
      },
    );

    expect(extractionRan).to.equal(true);
    expect(extractedDir).to.equal(bundleDir);
    expect(
      fs.existsSync(path.join(bundleDir, constants.BRIDGE_MANIFEST_FILE_NAME)),
    ).to.equal(true);
    expect(() =>
      verifyExecutableBeforeRun(bundleDir, "bin/bridge-cli", publicKeyPem),
    ).not.to.throw();
  });

  it("does not extract an archive when its signature is invalid", async () => {
    fs.appendFileSync(archivePath, "tampered");
    let extractionRan = false;
    let caught: Error | undefined;
    try {
      await verifyAndExtractBridgeBundle(
        archivePath,
        bundleDir,
        publicKeyPem,
        async () => {
          extractionRan = true;
        },
      );
    } catch (error) {
      caught = error as Error;
    }

    expect(caught).to.be.instanceOf(BridgeIntegrityError);
    expect(caught?.message).contains(
      constants.BRIDGE_INTEGRITY_SIGNATURE_ERROR,
    );
    expect(extractionRan).to.equal(false);
  });

  it("rejects malformed or traversing manifest paths", () => {
    const invalidManifest = Buffer.from(
      JSON.stringify({
        files: [{ path: "../outside", sha256: "a".repeat(64) }],
      }),
    );
    expect(() => parseManifest(invalidManifest)).to.throw(
      constants.BRIDGE_INTEGRITY_MANIFEST_ERROR,
    );
    expect(() => parseManifest(Buffer.from("{"))).to.throw(
      constants.BRIDGE_INTEGRITY_MANIFEST_ERROR,
    );
    expect(() =>
      parseManifest(
        Buffer.from(
          JSON.stringify({
            files: [
              { path: "manifest.json", sha256: "a".repeat(64) },
              { path: "bin/bridge-cli", sha256: "a".repeat(64) },
              { path: "bin/bridge-cli", sha256: "b".repeat(64) },
            ],
          }),
        ),
      ),
    ).to.throw(constants.BRIDGE_INTEGRITY_MANIFEST_ERROR);
    expect(() =>
      parseManifest(
        Buffer.from(
          JSON.stringify({
            files: [{ path: "/outside", sha256: "a".repeat(64) }],
          }),
        ),
      ),
    ).to.throw(constants.BRIDGE_INTEGRITY_MANIFEST_ERROR);
  });

  it("authenticates the manifest and validates only Bridge CLI, leaving adapter checks to Bridge", () => {
    fs.mkdirSync(bundleDir, { recursive: true });
    writeSignedManifest(true);
    expect(() =>
      verifyExecutableBeforeRun(bundleDir, "bin/bridge-cli", publicKeyPem),
    ).not.to.throw();

    fs.writeFileSync(
      path.join(bundleDir, "adapters", "test-adapter"),
      "tampered adapter",
    );
    fs.writeFileSync(path.join(bundleDir, "unlisted-adapter"), "extra adapter");
    expect(() =>
      verifyExecutableBeforeRun(bundleDir, "bin/bridge-cli", publicKeyPem),
    ).not.to.throw();

    fs.writeFileSync(path.join(bundleDir, "bin", "bridge-cli"), "tampered");
    expect(() =>
      verifyExecutableBeforeRun(bundleDir, "bin/bridge-cli", publicKeyPem),
    ).to.throw("hash mismatch for");
  });

  it("rechecks the executable hash immediately before execution", () => {
    fs.mkdirSync(bundleDir, { recursive: true });
    writeSignedManifest();
    expect(() =>
      verifyExecutableBeforeRun(bundleDir, "bin/bridge-cli", publicKeyPem),
    ).not.to.throw();

    fs.writeFileSync(path.join(bundleDir, "bin", "bridge-cli"), "tampered");
    expect(() =>
      verifyExecutableBeforeRun(bundleDir, "bin/bridge-cli", publicKeyPem),
    ).to.throw("hash mismatch for");
  });

  it("fails closed when signature files or a trusted key are missing", () => {
    expect(() =>
      verifyArchiveSignature(
        archivePath,
        `${archivePath}.missing`,
        publicKeyPem,
      ),
    ).to.throw(constants.BRIDGE_INTEGRITY_MISSING_ERROR);
    expect(() =>
      verifyArchiveSignature(
        archivePath,
        getSignaturePathForArchive(archivePath),
        "",
      ),
    ).to.throw(constants.BRIDGE_INTEGRITY_PUBLIC_KEY_MISSING_ERROR);
    expect(() =>
      verifyArchiveSignature(
        archivePath,
        getSignaturePathForArchive(archivePath),
        "invalid public key",
      ),
    ).to.throw(constants.BRIDGE_INTEGRITY_SIGNATURE_ERROR);
  });

  it("fails closed when extracted manifest metadata is missing", () => {
    fs.mkdirSync(bundleDir, { recursive: true });
    expect(() =>
      verifyExecutableBeforeRun(bundleDir, "bin/bridge-cli", publicKeyPem),
    ).to.throw(constants.BRIDGE_INTEGRITY_MISSING_ERROR);

    fs.writeFileSync(
      path.join(bundleDir, constants.BRIDGE_MANIFEST_FILE_NAME),
      JSON.stringify({
        files: [{ path: "bin/bridge-cli", sha256: "a".repeat(64) }],
      }),
    );
    expect(() =>
      verifyExecutableBeforeRun(bundleDir, "bin/bridge-cli", publicKeyPem),
    ).to.throw(constants.BRIDGE_INTEGRITY_MISSING_ERROR);
  });

  it("rejects an executable missing from the signed manifest or bundle", () => {
    fs.mkdirSync(bundleDir, { recursive: true });
    writeSignedManifest();
    expect(() =>
      verifyExecutableBeforeRun(bundleDir, "bin/not-bridge", publicKeyPem),
    ).to.throw("is not present in the signed manifest");

    fs.rmSync(path.join(bundleDir, "bin", "bridge-cli"));
    expect(() =>
      verifyExecutableBeforeRun(bundleDir, "bin/bridge-cli", publicKeyPem),
    ).to.throw("is not present in the signed manifest");
  });

  it("rechecks the executable before Bridge CLI is invoked", async () => {
    const sandbox = sinon.createSandbox();
    Object.defineProperty(inputs, "ENABLE_FEDRAMP_MODE", { value: true });
    const verificationStub = sandbox.stub(
      bridgeIntegrity,
      "verifyExecutableBeforeRun",
    );
    const execStub = sandbox.stub(taskLib, "exec").resolves(0);
    sandbox.stub(taskLib, "exist").returns(true);

    try {
      await new BridgeCli().executeBridgeCliCommand(bundleDir, tempDir, "");

      sinon.assert.callOrder(verificationStub, execStub);
      sinon.assert.calledOnce(verificationStub);
      sinon.assert.calledOnce(execStub);
    } finally {
      Object.defineProperty(inputs, "ENABLE_FEDRAMP_MODE", { value: false });
      sandbox.restore();
    }
  });
});
