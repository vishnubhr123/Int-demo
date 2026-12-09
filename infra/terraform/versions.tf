terraform {
  required_version = ">= 1.6"
  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 5.80"
    }
  }
  # State: set a real backend (S3 + DynamoDB lock) in backend.hcl for your account:
  #   terraform init -backend-config=backend.hcl
  # CI checks the code with `terraform init -backend=false` and a plan with dummy credentials.
  backend "s3" {}
}

provider "aws" {
  region = var.region

  # CI only: plan without an AWS account (no API calls, no state). Never set these for a real apply.
  skip_credentials_validation = var.offline_plan
  skip_requesting_account_id  = var.offline_plan
  skip_metadata_api_check     = var.offline_plan
  skip_region_validation      = var.offline_plan

  default_tags {
    tags = merge({ Application = "nexbridge", Environment = var.environment, ManagedBy = "terraform" }, var.tags)
  }
}
