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

### Confidence-level filter for Polaris SAST Fix PR

Use `polaris_fixpr_filter_confidence` (Classic Editor: *Confidence level(s) for SAST Fix PR*) to limit AI-generated Polaris SAST Fix PRs to fixes with the given confidence levels. It accepts a comma-separated list of `High`, `Medium` and `Low` (case-insensitive) and applies to SAST fixes only. When not set, it is not sent to Polaris and the default of `High` applies. Any other value fails the task before any issue is fetched.

```yaml
- task: BlackDuckSecurityScan@2
  inputs:
    polaris_server_url: $(POLARIS_SERVER_URL)
    polaris_access_token: $(POLARIS_ACCESS_TOKEN)
    polaris_assessment_types: 'SAST'
    polaris_fixpr_enabled: true
    polaris_fixpr_filter_confidence: 'High'
    azure_token: $(System.AccessToken)
```

As an alternative to Black Duck Security Scan, you also have the option to use Bridge CLI. <br/>
Detailed documentation for Bridge CLI can be found [here](https://docs.blackduck.com/r/bridge/latest/bridge-cli-guide/bridge-product-overview.html).
