// Copyright (c) 2026 Black Duck Software Inc. All rights reserved worldwide.

import { expect } from "chai";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import * as constants from "../../../src/blackduck-security-task/application-constant";
import * as inputs from "../../../src/blackduck-security-task/input";
import {
  isFedRampBridgeUrl,
  isFedRampPolarisUrl,
  validateFedRAMPMode,
} from "../../../src/blackduck-security-task/validator";
import { BridgeCli } from "../../../src/blackduck-security-task/bridge-cli";
import * as sinon from "sinon";
import * as taskLib from "azure-pipelines-task-lib/task";

describe("FedRAMP mode", () => {
  const originalPolar = [...constants.FEDRAMP_ALLOWED_POLARIS_DOMAIN_PATTERNS];
  const originalBridge = [...constants.FEDRAMP_ALLOWED_BRIDGE_HOSTS];

  function setInput(name: string, value: unknown): void {
    Object.defineProperty(inputs, name, { value, configurable: true });
  }

  beforeEach(() => {
    constants.FEDRAMP_ALLOWED_POLARIS_DOMAIN_PATTERNS.splice(
      0,
      constants.FEDRAMP_ALLOWED_POLARIS_DOMAIN_PATTERNS.length,
      "polaris.fedramp.example",
    );
    constants.FEDRAMP_ALLOWED_BRIDGE_HOSTS.splice(
      0,
      constants.FEDRAMP_ALLOWED_BRIDGE_HOSTS.length,
      "bridge.fedramp.example",
    );
  });

  afterEach(() => {
    constants.FEDRAMP_ALLOWED_POLARIS_DOMAIN_PATTERNS.splice(
      0,
      constants.FEDRAMP_ALLOWED_POLARIS_DOMAIN_PATTERNS.length,
      ...originalPolar,
    );
    constants.FEDRAMP_ALLOWED_BRIDGE_HOSTS.splice(
      0,
      constants.FEDRAMP_ALLOWED_BRIDGE_HOSTS.length,
      ...originalBridge,
    );
    setInput("ENABLE_FEDRAMP_MODE", false);
    setInput("POLARIS_SERVER_URL", "");
    setInput("BRIDGECLI_DOWNLOAD_URL", "");
  });

  describe("isFedRampPolarisUrl", () => {
    it("accepts a valid https URL on an allowed domain", () => {
      expect(
        isFedRampPolarisUrl("https://tenant.polaris.fedramp.example"),
      ).to.equal(true);
    });

    it("accepts the bare allowed domain", () => {
      expect(isFedRampPolarisUrl("https://polaris.fedramp.example")).to.equal(
        true,
      );
    });

    it("rejects a non-https URL", () => {
      expect(
        isFedRampPolarisUrl("http://tenant.polaris.fedramp.example"),
      ).to.equal(false);
    });

    it("rejects a lookalike host that only contains the allowed domain", () => {
      expect(
        isFedRampPolarisUrl("https://polaris.fedramp.example.evil.com"),
      ).to.equal(false);
    });

    it("rejects a host that merely ends with the domain text without a dot boundary", () => {
      expect(
        isFedRampPolarisUrl("https://evilpolaris.fedramp.example"),
      ).to.equal(false);
    });

    it("rejects a non-allowed host", () => {
      expect(
        isFedRampPolarisUrl("https://polaris.commercial.example"),
      ).to.equal(false);
    });

    it("rejects a malformed URL", () => {
      expect(isFedRampPolarisUrl("not a url")).to.equal(false);
    });

    it("fails closed when the allowlist is empty", () => {
      constants.FEDRAMP_ALLOWED_POLARIS_DOMAIN_PATTERNS.splice(0);
      expect(
        isFedRampPolarisUrl("https://tenant.polaris.fedramp.example"),
      ).to.equal(false);
    });
  });

  describe("isFedRampBridgeUrl", () => {
    const good =
      "https://bridge.fedramp.example/releases/bridge-cli-fips-bundle/1.0.0/bridge-cli-fips-bundle-1.0.0-linux64.zip";

    it("accepts a FIPS bundle path on an allowed host over https", () => {
      expect(isFedRampBridgeUrl(good)).to.equal(true);
    });

    it("rejects a non-FIPS bundle path", () => {
      expect(isFedRampBridgeUrl(good.replace(/-fips/g, ""))).to.equal(false);
    });

    it("rejects bridge-cli-fips-bundle only in the query string", () => {
      expect(
        isFedRampBridgeUrl(
          "https://bridge.fedramp.example/releases/bundle.zip?x=bridge-cli-fips-bundle",
        ),
      ).to.equal(false);
    });

    it("rejects a non-https URL", () => {
      expect(isFedRampBridgeUrl(good.replace("https:", "http:"))).to.equal(
        false,
      );
    });

    it("rejects a substring-spoofed host", () => {
      expect(
        isFedRampBridgeUrl(
          good.replace(
            "bridge.fedramp.example",
            "bridge.fedramp.example.evil.com",
          ),
        ),
      ).to.equal(false);
    });
  });

  describe("validateFedRAMPMode", () => {
    it("returns an empty array immediately when FedRAMP mode is off", () => {
      setInput("ENABLE_FEDRAMP_MODE", false);
      setInput("POLARIS_SERVER_URL", "http://not-allowed.example");
      expect(validateFedRAMPMode()).to.deep.equal([]);
    });

    it("returns no errors for a valid Polaris URL when enabled", () => {
      setInput("ENABLE_FEDRAMP_MODE", true);
      setInput("POLARIS_SERVER_URL", "https://tenant.polaris.fedramp.example");
      expect(validateFedRAMPMode()).to.deep.equal([]);
    });

    it("reports a missing Polaris URL", () => {
      setInput("ENABLE_FEDRAMP_MODE", true);
      setInput("POLARIS_SERVER_URL", "");
      const errors = validateFedRAMPMode();
      expect(errors.join(" ")).to.contain(
        constants.FEDRAMP_POLARIS_URL_MISSING_ERROR,
      );
    });

    it("collects a Polaris and a Bridge error together", () => {
      setInput("ENABLE_FEDRAMP_MODE", true);
      setInput("POLARIS_SERVER_URL", "https://polaris.commercial.example");
      setInput(
        "BRIDGECLI_DOWNLOAD_URL",
        "https://bridge.commercial.example/bridge-cli-bundle.zip",
      );
      const errors = validateFedRAMPMode();
      expect(errors).to.have.length(2);
      expect(errors).to.include(constants.FEDRAMP_POLARIS_URL_INVALID_ERROR);
      expect(errors).to.include(constants.FEDRAMP_BRIDGE_URL_INVALID_ERROR);
    });
  });

  describe("BridgeCli FIPS bundle selection", () => {
    it("uses the FIPS bundle name in the download URL when FedRAMP is on", () => {
      setInput("ENABLE_FEDRAMP_MODE", true);
      const bridge = new BridgeCli();
      expect(bridge.bridgeCliArtifactoryURL).to.contain(
        constants.BRIDGE_CLI_FIPS_BUNDLE_NAME,
      );
      expect(bridge.bridgeCliUrlPattern).to.contain(
        constants.BRIDGE_CLI_FIPS_BUNDLE_NAME,
      );
    });

    it("keeps the standard bundle name when FedRAMP is off", () => {
      setInput("ENABLE_FEDRAMP_MODE", false);
      const bridge = new BridgeCli();
      expect(bridge.bridgeCliArtifactoryURL).to.contain(
        constants.BRIDGE_CLI_BUNDLE_NAME,
      );
      expect(bridge.bridgeCliArtifactoryURL).to.not.contain("fips");
    });
  });

  describe("assertFipsBundleIfFedRamp", () => {
    let dir: string;

    beforeEach(() => {
      dir = fs.mkdtempSync(path.join(os.tmpdir(), "fedramp-fips-"));
    });

    afterEach(() => {
      fs.rmSync(dir, { recursive: true, force: true });
    });

    it("does nothing when FedRAMP is off, even with a non-FIPS directory", () => {
      setInput("ENABLE_FEDRAMP_MODE", false);
      fs.writeFileSync(
        path.join(dir, "versions.txt"),
        "bridge-cli-bundle: 3.0.0",
      );
      expect(() =>
        new BridgeCli().assertFipsBundleIfFedRamp(dir),
      ).to.not.throw();
    });

    it("rejects a non-FIPS versions.txt when FedRAMP is on", () => {
      setInput("ENABLE_FEDRAMP_MODE", true);
      fs.writeFileSync(
        path.join(dir, "versions.txt"),
        "bridge-cli-bundle: 3.0.0",
      );
      expect(() => new BridgeCli().assertFipsBundleIfFedRamp(dir)).to.throw(
        constants.FEDRAMP_FIPS_BINARY_REQUIRED_ERROR,
      );
    });

    it("rejects a directory with no versions.txt when FedRAMP is on", () => {
      setInput("ENABLE_FEDRAMP_MODE", true);
      expect(() => new BridgeCli().assertFipsBundleIfFedRamp(dir)).to.throw(
        constants.FEDRAMP_FIPS_BINARY_REQUIRED_ERROR,
      );
    });

    it("accepts a FIPS versions.txt when FedRAMP is on", () => {
      setInput("ENABLE_FEDRAMP_MODE", true);
      fs.writeFileSync(
        path.join(dir, "versions.txt"),
        "bridge-cli-fips-bundle: 3.0.0",
      );
      expect(() =>
        new BridgeCli().assertFipsBundleIfFedRamp(dir),
      ).to.not.throw();
    });
  });
  describe("executeBridgeCliCommand CHECK 3 gate", () => {
    let dir: string;
    let execStub: sinon.SinonStub;
    let sandbox: sinon.SinonSandbox;

    beforeEach(() => {
      dir = fs.mkdtempSync(path.join(os.tmpdir(), "fedramp-exec-"));
      sandbox = sinon.createSandbox();
      execStub = sandbox.stub(taskLib, "exec").resolves(0);
    });

    afterEach(() => {
      sandbox.restore();
      fs.rmSync(dir, { recursive: true, force: true });
    });

    function stageFipsBundle(
      binaryContent: string,
      manifestHash?: string,
    ): void {
      const exe =
        process.platform === "win32" ? "bridge-cli.exe" : "bridge-cli";
      fs.writeFileSync(path.join(dir, exe), binaryContent);
      fs.writeFileSync(
        path.join(dir, "versions.txt"),
        "bridge-cli-fips-bundle: 3.0.0",
      );
      const hash =
        manifestHash ??
        require("crypto")
          .createHash("sha256")
          .update(binaryContent)
          .digest("hex");
      fs.writeFileSync(
        path.join(dir, "manifest.json"),
        JSON.stringify({
          files: [
            { path: exe, sha256: hash },
            {
              path: "versions.txt",
              sha256: require("crypto")
                .createHash("sha256")
                .update(fs.readFileSync(path.join(dir, "versions.txt")))
                .digest("hex"),
            },
          ],
        }),
      );
    }

    it("runs the binary when CHECK 3 passes in FedRAMP mode", async () => {
      setInput("ENABLE_FEDRAMP_MODE", true);
      stageFipsBundle("good-binary");
      await new BridgeCli().executeBridgeCliCommand(dir, dir, "--help");
      expect(execStub.calledOnce).to.equal(true);
    });

    it("blocks execution when the binary was altered after extraction", async () => {
      setInput("ENABLE_FEDRAMP_MODE", true);
      stageFipsBundle("good-binary");
      fs.writeFileSync(
        path.join(
          dir,
          process.platform === "win32" ? "bridge-cli.exe" : "bridge-cli",
        ),
        "malware",
      );
      let threw = false;
      try {
        await new BridgeCli().executeBridgeCliCommand(dir, dir, "--help");
      } catch (e) {
        threw = true;
        expect((e as Error).message).to.contain(
          constants.BRIDGE_INTEGRITY_EXECUTABLE_ERROR,
        );
      }
      expect(threw).to.equal(true);
      expect(execStub.called).to.equal(false);
    });

    it("does not run the CHECK 3 gate when FedRAMP mode is off", async () => {
      setInput("ENABLE_FEDRAMP_MODE", false);
      fs.writeFileSync(
        path.join(
          dir,
          process.platform === "win32" ? "bridge-cli.exe" : "bridge-cli",
        ),
        "any",
      );
      await new BridgeCli().executeBridgeCliCommand(dir, dir, "--help");
      expect(execStub.calledOnce).to.equal(true);
    });
  });
});
