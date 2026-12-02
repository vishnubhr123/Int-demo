---
steering-version: 1.0.0
inclusion: fileMatch
fileMatchPattern: "*.yml,*.yaml,Dockerfile*,*.tf"
---

# CI/CD Pipelines — Leveraged Platform (LP)

## Pipeline File Naming

```
Build/
  <service>-core.yml           ← CI build (NuGet restore → build → publish → artifact)
  <service>-dev.yml            ← Deploy to dev
  <service>-qa.yml             ← Deploy to QA
  <service>-uat.yml            ← Deploy to UAT
  <service>-aws-staging.yml    ← Deploy to AWS staging
  <service>-prod.yml           ← Deploy to production
  <service>-ui-<env>.yml       ← Frontend builds
```

`<service>` = lowercase hyphenated: `auth`, `apinteg`, `user-management`, `budget`, etc.

## Pattern 1: CI Build (`<service>-core.yml`)

```yaml
trigger: none
pool:
  vmImage: 'windows-latest'
variables:
  solution: '**/*.sln'
  buildConfiguration: 'Release'
  projectPath: 'LP.<ServiceName>/LP.<ServiceName>.csproj'
steps:
  - task: NuGetToolInstaller@1
  - task: NuGetCommand@2
    inputs: { command: 'restore', restoreSolution: '$(solution)', feedsToUse: 'config' }
  - task: DotNetCoreCLI@2
    inputs: { command: 'build', projects: '$(projectPath)', arguments: '--configuration $(buildConfiguration)' }
  - task: DotNetCoreCLI@2
    inputs: { command: 'publish', projects: '$(projectPath)', arguments: '--configuration $(buildConfiguration) --output $(Build.ArtifactStagingDirectory)/publish' }
  - task: PublishBuildArtifacts@1
    inputs: { PathtoPublish: '$(Build.ArtifactStagingDirectory)/publish', ArtifactName: 'drop' }
```

## Pattern 2: Docker Deploy (`<service>-<env>.yml`)

```yaml
trigger: none
resources:
- repo: self
extends:
  template: pipeline-template.yml
  parameters:
    DOCKERFILE: 'docker_<service>'
    SERVICENAME: 'procurement_<service>'
    ENV: '<env>'
    DOCKERREGISTRYSERVICECONNECTION: '<guid>'
    IMAGEREPOSITORY: 'mspoc'
    CONTAINERREGISTRY: 'ppregistryprod.azurecr.io'
```

## Container Registry

All images: `ppregistryprod.azurecr.io/mspoc/<servicename>:<buildid>`

## Environment Progression

```
local (core) → dev → QA → UAT → aws-staging → prod
```

`trigger: none` on all pipelines — deployments are always manually triggered.

## Do / Don't

| Do | Don't |
|----|-------|
| Name files `<service>-<env>.yml` (lowercase, hyphenated) | Use inconsistent casing |
| Keep `trigger: none` on all pipelines | Add branch triggers |
| Use `extends: template: pipeline-template.yml` for deploys | Duplicate Docker build steps |
| Create separate pipeline files per environment | Use conditions/stages in a single file |

## Planned: GitHub Actions + ECR Migration

> **Status: Future** — The platform is planned to migrate from Azure Pipelines to GitHub Actions with Amazon ECR as the container registry. Until that migration is complete, all pipelines use the Azure Pipelines patterns documented above. New services should follow the current Azure Pipelines patterns; they will be migrated in bulk when the transition happens.
