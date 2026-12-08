// Copyright (c) 2024 Black Duck Software Inc. All rights reserved worldwide.

import * as inputs from '../../../src/blackduck-security-task/input';
import * as constants from '../../../src/blackduck-security-task/application-constant';
import * as validator from '../../../src/blackduck-security-task/validator';
import { expect } from 'chai';
import * as mocha from 'mocha';
import {ErrorCode} from "../../../src/blackduck-security-task/enum/ErrorCodes";
import {BLACKDUCKSCA_TOKEN_KEY, BLACKDUCKSCA_URL_KEY} from "../../../src/blackduck-security-task/application-constant";

describe("Validator test", () => {
    context('validator context',() => {
        afterEach(() => {
            Object.defineProperty(process, 'platform', {
                value: ''
              });
        });

        it('should return boolean validateBridgeUrl mac ', function () {
            Object.defineProperty(process, 'platform', {
                value: 'darwin'
              });
          
            const isValidURL = validator.validateBridgeUrl("https://test.com/test.zip")
            expect(isValidURL).equals(false);
        });

        it('should return boolean validateBridgeUrl wins32 ', function () {
          
            Object.defineProperty(process, 'platform', {
              value: 'win32'
            });
        
            const isValidURL = validator.validateBridgeUrl("https://test.com/test.zip")
            expect(isValidURL).equals(false);
        });

        it('should return boolean validateBridgeUrl linux ', function () {
         
            Object.defineProperty(process, 'platform', {
              value: 'linux'
            });
        
            const isValidURL = validator.validateBridgeUrl("https://test.com/test.zip")
            expect(isValidURL).equals(false);
        });

        it('should return boolean validateBridgeUrl linux ', function () {
          
            // redefine process.platform
            Object.defineProperty(process, 'platform', {
              value: ''
            });
        
            const isValidURL = validator.validateBridgeUrl("https:\\test.com\.zip")
            expect(isValidURL).equals(false);
        });




    });

    context('Polaris validation', () => {
        afterEach(() => {
            Object.defineProperty(inputs, 'POLARIS_SERVER_URL', {value: ''})
            Object.defineProperty(inputs, 'POLARIS_ACCESS_TOKEN', {value: ''})
            Object.defineProperty(inputs, 'POLARIS_APPLICATION_NAME', {value: ''})
            Object.defineProperty(inputs, 'POLARIS_PROJECT_NAME', {value: ''})
            Object.defineProperty(inputs, 'POLARIS_BRANCH_NAME', {value: ''})
            Object.defineProperty(inputs, 'POLARIS_ASSESSMENT_TYPES', {value: []})

            Object.defineProperty(inputs, 'COVERITY_URL', {value: ''})
            Object.defineProperty(inputs, 'SRM_URL', {value: ''})
        });

        it('should return empty array for validateScanType', function () {
            Object.defineProperty(inputs, 'POLARIS_SERVER_URL', {value: 'server_url'});
            Object.defineProperty(inputs, 'COVERITY_URL', {value: 'COVERITY_URL'})
            Object.defineProperty(inputs, 'BLACKDUCKSCA_URL', {value: 'BLACKDUCKSCA_URL'})
            Object.defineProperty(inputs, 'SRM_URL', {value: 'SRM_URL'})
            const validationsErrors = validator.validateScanTypes();
            expect(validationsErrors.length).equals(0);
        });

        it('should have error for no scan type provided', function () {
            const validationsErrors = validator.validateScanTypes();
            expect(validationsErrors.length).greaterThan(0);
            expect(validationsErrors[0]).contains(constants.POLARIS_SERVER_URL_KEY);
        });

        it('should return empty array for validatePolarisInputs', function () {
            Object.defineProperty(inputs, 'POLARIS_SERVER_URL', {value: 'server_url'})
            Object.defineProperty(inputs, 'POLARIS_ACCESS_TOKEN', {value: 'access_token'})
            Object.defineProperty(inputs, 'POLARIS_APPLICATION_NAME', {value: 'POLARIS_APPLICATION_NAME'})
            Object.defineProperty(inputs, 'POLARIS_PROJECT_NAME', {value: 'POLARIS_PROJECT_NAME'})
            Object.defineProperty(inputs, 'POLARIS_BRANCH_NAME', {value: 'POLARIS_BRANCH_NAME'})
            Object.defineProperty(inputs, 'POLARIS_ASSESSMENT_TYPES', {value: ['SCA','sast']});

            const polarisValidationErrors = validator.validatePolarisInputs();
            expect(polarisValidationErrors.length).equals(0);
        });

        it('should return mandatory fields missing error for validatePolarisInputs', function () {
            Object.defineProperty(inputs, 'POLARIS_SERVER_URL', {value: 'server_url'})

            const polarisValidationErrors = validator.validatePolarisInputs();
            expect(polarisValidationErrors.length).greaterThan(0);
            expect(polarisValidationErrors[0]).contains("["
                .concat(constants.POLARIS_ACCESS_TOKEN_KEY).concat(",")
                .concat(constants.POLARIS_ASSESSMENT_TYPES_KEY)
                .concat("] - required parameters for polaris is missing"))
        });
    });

    context('Coverity validation', () => {
        afterEach(() => {
            Object.defineProperty(inputs, 'COVERITY_URL', {value: ''})
            Object.defineProperty(inputs, 'COVERITY_USER_NAME', {value: ''})
            Object.defineProperty(inputs, 'COVERITY_USER_PASSWORD', {value: ''})
            Object.defineProperty(inputs, 'COVERITY_PROJECT_NAME', {value: ''})
            Object.defineProperty(inputs, 'COVERITY_STREAM_NAME', {value: ''})
            Object.defineProperty(inputs, 'COVERITY_INSTALL_DIRECTORY', {value: ''})
            Object.defineProperty(inputs, 'COVERITY_POLICY_VIEW', {value: ''})
        });

        it('should return empty array for validateCoverityInputs', function () {
            Object.defineProperty(inputs, 'COVERITY_URL', {value: 'https://test.com'})
            Object.defineProperty(inputs, 'COVERITY_USER', {value: 'test-user'})
            Object.defineProperty(inputs, 'COVERITY_USER_PASSWORD', {value: 'password'})
            Object.defineProperty(inputs, 'COVERITY_PROJECT_NAME', {value: 'test'})
            Object.defineProperty(inputs, 'COVERITY_STREAM_NAME', {value: 'test'})

            const polarisValidationErrors = validator.validateCoverityInputs();
            expect(polarisValidationErrors.length).equals(0);
        });

        it('should return mandatory fields missing error for validateCoverityInputs', function () {
            Object.defineProperty(inputs, 'COVERITY_URL', {value: 'https://test.com'})

            const coverityValidationErrors = validator.validateCoverityInputs();
            expect(coverityValidationErrors.length).greaterThan(0);
            expect(coverityValidationErrors[0]).contains("["
                .concat(constants.COVERITY_PASSWORD_KEY)
                .concat("] - required parameters for coverity is missing"))
        });

        it('should return false for invalid coverity install directory', function () {
            Object.defineProperty(inputs, 'COVERITY_URL', {value: 'https://test.com'})
            const validInstallDirectory = validator.validateCoverityInstallDirectoryParam("test-drectory");
            expect(validInstallDirectory).equals(false)
        });

        it('should return true for valid coverity install directory', function () {
            Object.defineProperty(inputs, 'COVERITY_URL', {value: 'https://test.com'})
            const validInstallDirectory = validator.validateCoverityInstallDirectoryParam(process.cwd());
            expect(validInstallDirectory).equals(true)
        });

    });

    context('Blackduck SCA validation', () => {
        afterEach(() => {
            Object.defineProperty(inputs, 'BLACKDUCKSCA_URL', {value: ''})
            Object.defineProperty(inputs, 'BLACKDUCKSCA_API_TOKEN', {value: ''})
            Object.defineProperty(inputs, 'DETECT_INSTALL_DIRECTORY', {value: ''})
            Object.defineProperty(inputs, 'BLACKDUCKSCA_SCAN_FULL', {value: true})
            Object.defineProperty(inputs, 'BLACKDUCKSCA_SCAN_FAILURE_SEVERITIES', {value: []})

            Object.defineProperty(inputs, 'BLACKDUCKSCA_URL', {value: ''})
        });

        it('should return empty array for validateScanType', function () {
            Object.defineProperty(inputs, 'BLACKDUCKSCA_URL', {value: 'BLACKDUCKSCA_URL'})
            const validationsErrors = validator.validateScanTypes();
            expect(validationsErrors.length).equals(3);
        });

        it('should have error for no scan type provided', function () {
            const validationsErrors = validator.validateScanTypes();
            expect(validationsErrors.length).greaterThan(0);
            expect(validationsErrors[1]).contains(constants.BLACKDUCKSCA_URL_KEY);
        });

        it('should return empty array for validateBlackDuckSCAInputs', function () {
            Object.defineProperty(inputs, 'BLACKDUCKSCA_URL', {value: 'server_url'})
            Object.defineProperty(inputs, 'BLACKDUCKSCA_API_TOKEN', {value: 'access_token'})
            Object.defineProperty(inputs, 'BLACKDUCKSCA_SCAN_FULL', {value: true})
            Object.defineProperty(inputs, 'BLACKDUCKSCA_SCAN_FAILURE_SEVERITIES', {value: ["BLOCKER","CRITICAL","TRIVIAL"]});

            const bdValidationErrors = validator.validateBlackDuckSCAInputs();
            expect(bdValidationErrors.length).equals(0);
        });

        it('should return boolean for invalid Blackduck Failure Severities', function () {
            Object.defineProperty(inputs, 'BLACKDUCKSCA_URL', {value: 'server_url'})
            Object.defineProperty(inputs, 'BLACKDUCKSCA_API_TOKEN', {value: 'access_token'})
            Object.defineProperty(inputs, 'BLACKDUCKSCA_SCAN_FAILURE_SEVERITIES', {value: []});

            const isValid = validator.validateBlackduckFailureSeverities([]);
            expect(isValid).equals(false);
        });

        it('should return mandatory fields missing error for validateBlackDuckSCAInputs', function () {
            Object.defineProperty(inputs, 'BLACKDUCKSCA_URL', {value: 'server_url'})

            const bdValidationErrors = validator.validateBlackDuckSCAInputs();
            expect(bdValidationErrors.length).greaterThan(0);
            expect(bdValidationErrors[0]).contains('['.concat(constants.BLACKDUCKSCA_TOKEN_KEY).concat('] - required parameters for blackducksca is missing'))
        });
    });
    context('SRM validation',()=>{
            afterEach(() => {
                Object.defineProperty(inputs, 'SRM_URL', {value: ''})
                Object.defineProperty(inputs, 'SRM_APIKEY', {value: ''})
                Object.defineProperty(inputs, 'SRM_ASSESSMENT_TYPES', {value: ''})
                Object.defineProperty(inputs, 'SRM_PROJECT_NAME', {value: ''})
                Object.defineProperty(inputs, 'SRM_BRANCH_NAME', {value: ''})
                Object.defineProperty(inputs, 'SRM_BRANCH_PARENT', {value: ''})
                Object.defineProperty(inputs, 'COVERITY_EXECUTION_PATH', {value: ''})
                Object.defineProperty(inputs, 'BLACKDUCK_EXECUTION_PATH', {value: ''})
            });

        it('should return empty array for validateScanType', function () {
            Object.defineProperty(inputs, 'SRM_URL', {value: 'SRM_URL'})
            const validationsErrors = validator.validateScanTypes();
            expect(validationsErrors.length).equals(3);
        });

        it('should have error for no scan type provided', function () {
            const validationsErrors = validator.validateScanTypes();
            expect(validationsErrors.length).greaterThan(0);
            expect(validationsErrors[3]).contains(constants.SRM_URL_KEY);
        });
        it('should return empty array for validateSrmInputs', function () {
            Object.defineProperty(inputs, 'SRM_URL', {value: 'srm_url'})
            Object.defineProperty(inputs, 'SRM_APIKEY', {value: 'srm_apikey'})
            Object.defineProperty(inputs, 'SRM_ASSESSMENT_TYPES', {value: ['SCA','SAST']})

            const validationErrors = validator.validateSrmInputs();
            expect(validationErrors.length).equals(0);
        });

        it('should failed with messing SRM parameters', function () {
            Object.defineProperty(inputs, 'SRM_URL', {value: 'srm_url'})
            Object.defineProperty(inputs, 'SRM_APIKEY', {value: ''})
            Object.defineProperty(inputs, 'SRM_ASSESSMENT_TYPES', {value: ''})

            const validationErrors = validator.validateSrmInputs();
            expect(validationErrors.length).greaterThan(0);
            expect(validationErrors[0]).contains('[srm_apikey,srm_assessment_types] - required parameters for srm is missing '.concat(ErrorCode.MISSING_REQUIRED_PARAMETERS.toString()));
        });
    })
});

describe("FedRAMP mode validation", () => {
    const fipsBridgeUrl = "https://repo.blackduck.com/bds-integrations-release/com/blackduck/integration/bridge/binaries/bridge-cli-fips-bundle/2.0.0/bridge-cli-fips-bundle-2.0.0-win64.zip";

    function setFedRampInputs(bridgeUrl: string, polarisUrl = "") {
        Object.defineProperty(inputs, 'ENABLE_FEDRAMP_MODE', {value: true});
        Object.defineProperty(inputs, 'POLARIS_SERVER_URL', {value: polarisUrl});
        Object.defineProperty(inputs, 'BRIDGECLI_DOWNLOAD_URL', {value: bridgeUrl});
    }

    afterEach(() => {
        Object.defineProperty(inputs, 'ENABLE_FEDRAMP_MODE', {value: false});
        Object.defineProperty(inputs, 'POLARIS_SERVER_URL', {value: ''});
        Object.defineProperty(inputs, 'BRIDGECLI_DOWNLOAD_URL', {value: ''});
    });

    it('returns no errors when FedRAMP mode is off', function () {
        setFedRampInputs('https://example.com/bridge-cli-bundle-2.0.0-win64.zip');
        Object.defineProperty(inputs, 'ENABLE_FEDRAMP_MODE', {value: false});
        expect(validator.validateFedRAMPMode()).to.deep.equal([]);
    });

    it('does not validate the Polaris server URL in FedRAMP mode', function () {
        setFedRampInputs('', 'http://polaris.example.com');
        expect(validator.validateFedRAMPMode()).to.deep.equal([]);
    });

    it('accepts a custom Bridge CLI URL when the final ZIP filename contains fips', function () {
        setFedRampInputs(fipsBridgeUrl);
        expect(validator.validateFedRAMPMode()).to.deep.equal([]);
    });

    it('rejects a custom Bridge URL when fips appears only in a directory name', function () {
        setFedRampInputs(
            'https://repo.blackduck.com/bridge-cli-fips-bundle/2.0.0/bridge-cli-bundle-2.0.0-win64.zip',
        );
        const errors = validator.validateFedRAMPMode();
        expect(errors.length).equals(1);
        expect(errors[0]).contains(constants.FEDRAMP_BRIDGE_URL_INVALID_ERROR);
    });

    it('rejects a custom Bridge URL when fips appears only in its query string', function () {
        setFedRampInputs(
            'https://repo.blackduck.com/bridge-cli-bundle-2.0.0-win64.zip?bundle=fips',
        );
        const errors = validator.validateFedRAMPMode();
        expect(errors.length).equals(1);
        expect(errors[0]).contains(constants.FEDRAMP_BRIDGE_URL_INVALID_ERROR);
    });

    it('rejects a lookalike Bridge hostname', function () {
        setFedRampInputs(
            fipsBridgeUrl.replace('repo.blackduck.com', 'repo.blackduck.com.evil.com'),
        );
        const errors = validator.validateFedRAMPMode();
        expect(errors.length).equals(1);
        expect(errors[0]).contains(constants.FEDRAMP_BRIDGE_URL_INVALID_ERROR);
    });

    it('rejects a non-HTTPS Bridge URL', function () {
        setFedRampInputs(fipsBridgeUrl.replace('https://', 'http://'));
        const errors = validator.validateFedRAMPMode();
        expect(errors.length).equals(1);
        expect(errors[0]).contains(constants.FEDRAMP_BRIDGE_URL_INVALID_ERROR);
    });

    it('rejects a URL that is not an approved host', function () {
        setFedRampInputs(
            'https://example.com/bridge-cli-fips-bundle-2.0.0-win64.zip',
        );
        const errors = validator.validateFedRAMPMode();
        expect(errors.length).equals(1);
        expect(errors[0]).contains(constants.FEDRAMP_BRIDGE_URL_INVALID_ERROR);
    });

});