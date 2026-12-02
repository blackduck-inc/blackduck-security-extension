// Copyright (c) 2026 Black Duck Software Inc. All rights reserved worldwide.

import { expect } from "chai";
import * as crypto from "crypto";
import { execFileSync } from "child_process";
import * as fs from "fs";
import * as http from "http";
import { AddressInfo } from "net";
import * as os from "os";
import * as path from "path";
import * as constants from "../../../src/blackduck-security-task/application-constant";
import * as inputs from "../../../src/blackduck-security-task/input";
import { BridgeCli } from "../../../src/blackduck-security-task/bridge-cli";

// Exercises the real download path (HTTP fetch, .sig fetch, CHECK 1, extraction, CHECK 2,
// CHECK 3, execution) against a dummy signed bundle served from a local HTTP server.
// The public key is injected for the test only; the source keeps its placeholder.
describe("FedRAMP download path (local dummy bundle)", function () {
  this.timeout(30000);

  const hasZip = (() => {
    try {
      execFileSync("zip", ["-v"], { stdio: "ignore" });
      return true;
    } catch {
      return false;
    }
  })();

  function zipNameForTests(): string {
    const platformToken =
      process.platform === "darwin"
        ? "macos_arm"
        : process.platform === "win32"
          ? "win64"
          : "linux64";
    return `bridge-cli-fips-bundle-9.9.9-${platformToken}.zip`;
  }

  let server: http.Server;
  let baseUrl: string;
  let served: Record<string, Buffer> = {};
  let workDir: string;
  let installDir: string;
  let publicKeyPem: string;

  function setInput(name: string, value: unknown): void {
    Object.defineProperty(inputs, name, { value, configurable: true });
  }

  const realPlatform = Object.getOwnPropertyDescriptor(process, "platform");
  const envSnapshot = { ...process.env };

  before(async function () {
    if (!hasZip) {
      this.skip();
    }
    // Other specs override process.platform and do not always restore it. Pin the real value
    // for this spec so its paths resolve for the host OS regardless of test order.
    Object.defineProperty(process, "platform", {
      value: os.platform(),
      configurable: true,
    });
    const pair = crypto.generateKeyPairSync("ec", { namedCurve: "P-256" });
    publicKeyPem = pair.publicKey.export({
      type: "spki",
      format: "pem",
    }) as string;

    const bundleFiles: Record<string, string> = {
      "bridge-cli": '#!/bin/sh\necho dummy-bridge-ran "$@"\nexit 0\n',
      "versions.txt": "bridge-cli-fips-bundle: 9.9.9\n",
    };
    const stage = fs.mkdtempSync(path.join(os.tmpdir(), "fedramp-dl-stage-"));
    for (const [rel, content] of Object.entries(bundleFiles)) {
      fs.writeFileSync(path.join(stage, rel), content, { mode: 0o755 });
    }
    const manifest = {
      files: Object.keys(bundleFiles).map((rel) => ({
        path: rel,
        sha256: crypto
          .createHash("sha256")
          .update(fs.readFileSync(path.join(stage, rel)))
          .digest("hex"),
      })),
    };
    fs.writeFileSync(
      path.join(stage, "manifest.json"),
      JSON.stringify(manifest),
    );

    const platformToken =
      process.platform === "darwin"
        ? "macos_arm"
        : process.platform === "win32"
          ? "win64"
          : "linux64";
    const zipName = `bridge-cli-fips-bundle-9.9.9-${platformToken}.zip`;
    const zipPath = path.join(
      fs.mkdtempSync(path.join(os.tmpdir(), "fedramp-dl-zip-")),
      zipName,
    );
    execFileSync("zip", ["-qr", zipPath, "."], { cwd: stage });
    const zipBytes = fs.readFileSync(zipPath);
    const sigBytes = crypto.sign("sha256", zipBytes, {
      key: pair.privateKey,
      dsaEncoding: "der",
    });
    served = {
      [`/${zipName}`]: zipBytes,
      [`/${zipName}.sig`]: sigBytes,
    };

    server = http.createServer((req, res) => {
      const body = served[req.url ?? ""];
      if (!body) {
        res.writeHead(404);
        res.end();
        return;
      }
      res.writeHead(200, { "Content-Length": body.length });
      res.end(body);
    });
    await new Promise<void>((resolve) =>
      server.listen(0, "127.0.0.1", () => resolve()),
    );
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  after(() => {
    if (server) {
      server.close();
    }
    if (realPlatform) {
      Object.defineProperty(process, "platform", realPlatform);
    }
  });

  beforeEach(() => {
    // Start each test from the real environment, not state left by other specs.
    Object.assign(process.env, envSnapshot);
    // Re-pin the host platform per test: other specs leave process.platform overridden.
    Object.defineProperty(process, "platform", {
      value: os.platform(),
      configurable: true,
    });
    workDir = fs.mkdtempSync(path.join(os.tmpdir(), "fedramp-dl-work-"));
    installDir = path.join(workDir, "install");
    fs.mkdirSync(installDir);
    Object.defineProperty(constants, "BRIDGE_CLI_PUBLIC_KEY_PEM", {
      value: publicKeyPem,
      configurable: true,
    });
    setInput("ENABLE_FEDRAMP_MODE", true);
    setInput("BRIDGECLI_INSTALL_DIRECTORY_KEY", installDir);
    setInput("BRIDGECLI_DOWNLOAD_URL", `${baseUrl}/${zipNameForTests()}`);
  });

  afterEach(() => {
    // Restore env and platform so this spec leaves no state behind for others.
    for (const key of Object.keys(process.env)) {
      if (!(key in envSnapshot)) {
        delete process.env[key];
      }
    }
    Object.assign(process.env, envSnapshot);
    if (realPlatform) {
      Object.defineProperty(process, "platform", realPlatform);
    }
    Object.defineProperty(constants, "BRIDGE_CLI_PUBLIC_KEY_PEM", {
      value: "",
      configurable: true,
    });
    setInput("ENABLE_FEDRAMP_MODE", false);
    setInput("BRIDGECLI_INSTALL_DIRECTORY_KEY", "");
    setInput("BRIDGECLI_DOWNLOAD_URL", "");
    fs.rmSync(workDir, { recursive: true, force: true });
  });

  it("downloads, verifies, extracts, and runs a correctly signed bundle", async function () {
    if (!hasZip) {
      this.skip();
    }
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "fedramp-dl-temp-"));
    const bridge = new BridgeCli();
    const exePath = await bridge.downloadAndExtractBridgeCli(tempDir);

    expect(fs.existsSync(path.join(exePath, "bridge-cli"))).to.equal(true);
    const code = await bridge.executeBridgeCliCommand(
      exePath,
      workDir,
      "--stage polaris",
    );
    expect(code).to.equal(0);
  });

  it("rejects a bundle whose .sig does not match, and extracts nothing", async function () {
    if (!hasZip) {
      this.skip();
    }
    const original = served[`/${zipNameForTests()}.sig`];
    served[`/${zipNameForTests()}.sig`] = Buffer.alloc(original.length, 1);
    try {
      const tempDir = fs.mkdtempSync(
        path.join(os.tmpdir(), "fedramp-dl-temp-"),
      );
      let message = "";
      try {
        await new BridgeCli().downloadAndExtractBridgeCli(tempDir);
      } catch (e) {
        message = (e as Error).message;
      }
      expect(message).to.contain(constants.BRIDGE_INTEGRITY_SIGNATURE_ERROR);
      expect(fs.readdirSync(installDir)).to.have.length(0);
    } finally {
      served[`/${zipNameForTests()}.sig`] = original;
    }
  });

  it("fails closed with the placeholder (empty) public key", async function () {
    if (!hasZip) {
      this.skip();
    }
    Object.defineProperty(constants, "BRIDGE_CLI_PUBLIC_KEY_PEM", {
      value: "",
      configurable: true,
    });
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "fedramp-dl-temp-"));
    let message = "";
    try {
      await new BridgeCli().downloadAndExtractBridgeCli(tempDir);
    } catch (e) {
      message = (e as Error).message;
    }
    expect(message).to.contain(constants.BRIDGE_INTEGRITY_SIGNATURE_ERROR);
  });
});
