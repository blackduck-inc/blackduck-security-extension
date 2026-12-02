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

## FedRAMP Mode

Set `fedrampMode` (YAML: `fedramp_mode`) to `true` to run in FedRAMP mode. The default is `false`, and behavior is unchanged when it is unset or false.

When enabled, the task:

- Uses the FIPS Bridge CLI bundle (`bridge-cli-fips-bundle`) for downloads, version checks, and install paths.
- Validates `POLARIS_SERVER_URL` before any input file is written, download, or execution. It must be `https://` and its hostname must match an allowed FedRAMP Polaris domain by hostname suffix. Lookalike hosts such as `polaris.<allowed>.evil.com` are rejected. A missing URL fails the job with a clear error.
- Validates a custom `BRIDGECLI_DOWNLOAD_URL`. It must be `https://`, its hostname must be on the FedRAMP Bridge host allowlist, and `bridge-cli-fips-bundle` must appear in the path (not only the query string).
- Verifies the downloaded Bridge bundle before extraction (the archive's detached signature must match Bridge's public key), verifies the extracted files against `manifest.json`, and re-verifies the executable before each run. Any failure stops the job.
- Rejects a pre-installed Bridge (air-gap or `bridgecli_install_directory`) unless its `versions.txt` contains the `bridge-cli-fips-bundle` key.

The allowed Polaris domains, the Bridge FIPS host list, and Bridge's public key are configured in `application-constant.ts`. They are placeholders until confirmed, and FedRAMP mode fails closed while they are empty.

Intel-based macOS is not supported; macOS always uses the ARM Bridge CLI bundle.

As an alternative to Black Duck Security Scan, you also have the option to use Bridge CLI. <br/>
Detailed documentation for Bridge CLI can be found [here](https://docs.blackduck.com/r/bridge/latest/bridge-cli-guide/bridge-product-overview.html).
