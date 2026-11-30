// Copyright (c) 2024 Black Duck Software Inc. All rights reserved worldwide.

import { AzureData } from "./azure";
import { AsyncMode } from "./async-mode";
import { Reports } from "./reports";
import { CoverityArbitrary } from "./coverity";
import { BlackDuckDetect } from "./blackduckSCA";
import { Bridge } from "./bridge";
import { Network } from "./common";

export interface Polaris {
  polaris: PolarisData;
  project?: ProjectData;
  azure?: AzureData;
  coverity?: CoverityArbitrary;
  detect?: BlackDuckDetect;
  bridge: Bridge;
  network?: Network;
}

export interface PolarisData extends AsyncMode {
  triage?: string;
  accesstoken: string;
  serverUrl: string;
  application: { name: string };
  branch: Branch;
  project: { name: string };
  assessment: { types: string[]; mode?: string };
  prcomment?: PRComment;
  fixpr?: PolarisFixPrData;
  reports?: Reports;
  test?: Test;
  artifactToUpload?: string;
  container?: Container;
  dummyParamOne?: string[];
  dummyParamTwo?: string;
}

export interface Container {
  name?: string;
}
export interface TestTypeLocation {
  type?: string | string[];
  location?: string;
}

export interface Test {
  sca?: TestTypeLocation;
  sast?: TestTypeLocation;
}

export interface Branch {
  name?: string;
  parent: { name?: string };
}

export interface PRComment {
  enabled: boolean;
  severities: string[];
  filter?: PRCommentFilterData;
}

export interface PRCommentFilterData {
  issueTypes?: string[];
}

export interface PolarisFixPrData {
  enabled?: boolean;
  maxCount?: number;
  useUpgradeGuidance?: string[];
  filter?: PolarisFixPrFilterData;
}

export interface PolarisFixPrFilterData {
  severities?: string[];
  issueTypes?: string[];
}

export interface ProjectData {
  directory?: string;
  source?: {
    archive?: string;
    preserveSymLinks?: boolean;
    excludes?: string[];
  };
}

export enum POLARIS_ASSESSMENT_MODES {
  CI = "CI",
  SOURCE_UPLOAD = "SOURCE_UPLOAD",
  SOURCEUPLOAD = "SOURCEUPLOAD",
}
