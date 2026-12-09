# Black Duck Security Scan for Azure DevOps

**NOTE:** If you are currently using the old Synopsys Security Scan extension, please follow these <a href="https://community.blackduck.com/s/article/integrations-black-duck-migration-instructions">instructions</a> to migrate from Synopsys Security Scan extension to this new Black Duck Security Scan extension. 

Black Duck Security Scan Extension for Azure DevOps enables you to configure your Azure pipeline to run Black Duck security testing and take action on the results.
Black Duck Security Scan leverages Bridge CLI, allowing you to run tests for several Black Duck products from the command line.

To use Black Duck Security Scan, please follow the steps below:

1. Configure Azure DevOps as described in the [Azure Prerequisites](https://docs.blackduck.com/r/bridge/latest/bridge-cli-guide/setting-up-black-duck-security-scan-extension.html) page.
2. Install and configure Black Duck Security Scan for the Black Duck product you are using. <br/>
[Polaris](https://docs.blackduck.com/r/bridge/latest/bridge-cli-guide/using-the-black-duck-security-scan-extension-with-polaris.html) <br/>
[Black Duck SCA](https://docs.blackduck.com/r/bridge/latest/bridge-cli-guide/using-the-black-duck-security-scan-extension-with-black-duck-sca.html)  <br/>
[Coverity](https://docs.blackduck.com/r/bridge/latest/bridge-cli-guide/using-the-black-duck-security-scan-extension-with-coverity.html) <br/>
3. For additional configuration options, visit the [Additional Azure Configuration](https://docs.blackduck.com/r/bridge/latest/bridge-cli-guide/additional-azure-devops-configuration.html) page.

As an alternative to Black Duck Security Scan, you also have the option to use Bridge CLI. <br/>
Detailed documentation for Bridge CLI can be found [here](https://docs.blackduck.com/r/bridge/latest/bridge-cli-guide/bridge-product-overview.html).

## FedRAMP Mode

Set `fedramp_mode: true` (YAML) or tick **FedRAMP Mode** (Classic Editor, `fedrampMode`) under **Network Options** to run the scan in FedRAMP mode. FedRAMP mode:

- Uses the FIPS Bridge CLI bundle (`bridge-cli-fips-bundle`) for downloads, the default install directory, and version checks.
- Requires a FIPS-enabled Node/OpenSSL runtime and rejects `network_ssl_trustAll: true` and `network_ssl_cert_file` (the current download fallback cannot safely preserve custom-CA verification).
- Validates a custom `bridgecli_download_url` before command preparation or download. No Polaris URL validation is performed by this extension.
- Checks the extracted bundle's `versions.txt` for the `bridge-cli-bundle:` key, including for air-gap and `bridgecli_install_directory` installs. The FIPS download and remote latest-version metadata still use the `bridge-cli-fips-bundle` name. The extracted key is a version marker, not proof that the bundle is FIPS.
- Verifies the detached ZIP signature before extraction, authenticates `manifest.json` and checks only the Bridge CLI binary against its SHA-256 entry after extraction, then rechecks that binary immediately before each invocation. Bridge is responsible for validating adapters and other tools when it is about to execute them.
- Fails closed before preparing scan input or executing Bridge CLI until the trusted signing public key is configured. A `versions.txt` marker is not a cryptographic integrity check.

YAML example:

```yaml
- task: BlackDuckSecurityScan@2
  inputs:
    fedramp_mode: true
    scanType: polaris
    polaris_server_url: https://polaris.blackduck-fedramp.com
    polaris_access_token: $(POLARIS_ACCESS_TOKEN)
    polaris_assessment_types: SCA
```

Classic Editor: enable **FedRAMP Mode** under **Network Options**. Configure the Polaris URL as required by your environment; the extension does not validate it in FedRAMP mode.

Validation rules (parsed with `new URL()`):

- **Bridge CLI download URL** (`bridgecli_download_url`, optional custom URL): must use `https:`, its hostname must be in the configured temporary allowlist (`repo.blackduck.com`), and the final ZIP filename itself must contain `fips`. A lookalike hostname or a `fips` value in a directory or query string is rejected. The generated default URL selects the FIPS bundle automatically.

Air-gap usage: with `fedramp_mode` and `network_airgap` both set, the task skips the download and resolves the local Bridge CLI from the FIPS default install directory (`bridge-cli-fips-bundle`). Install the FIPS bundle there, or point `bridgecli_install_directory` at it.

Install directory behavior: with `fedramp_mode` and `bridgecli_install_directory` both set, the Bridge CLI is looked up under that directory using the FIPS bundle name and its signed integrity metadata is checked before execution. Because the extracted `versions.txt` uses the same `bridge-cli-bundle:` key for both distributions, that key cannot distinguish a standard bundle from a FIPS bundle. A signed FIPS-specific marker or equivalent Bridge metadata is needed to make that distinction for air-gap and pre-installed bundles.

**Integrity verification assumptions:** The provisional verifier expects a DER-encoded ECDSA P-256/SHA-256 signature at `<archive>.sig`, a root `manifest.json` shaped as `{ "files": [{ "path": "...", "sha256": "<64 hex characters>" }] }`, and a DER-encoded signature at `manifest.json.sig`. The signing key constant is intentionally empty until Bridge supplies the trusted public key, so production FedRAMP execution fails closed meanwhile. Confirm these conventions with Bridge before enabling it. For air-gap or preinstalled bundles, keep both `manifest.json` and `manifest.json.sig` with the extracted files.
