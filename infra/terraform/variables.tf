variable "region" {
  type    = string
  default = "us-east-1"
}
variable "environment" {
  description = "Environment name, for example nonprod. Used in every resource name."
  type        = string
  default     = "nonprod"
  validation {
    condition     = can(regex("^[a-z][a-z0-9-]{1,20}$", var.environment))
    error_message = "Use 2 to 21 lower-case letters, digits or dashes."
  }
}
variable "account_id" {
  description = "AWS account id (used in ARNs so the plan needs no API call)."
  type        = string
}
variable "availability_zones" {
  description = "Two or three availability zones of the region."
  type        = list(string)
  default     = ["us-east-1a", "us-east-1b"]
}
variable "existing_vpc_id" {
  description = "Use this VPC instead of creating one (then also set the subnet ids)."
  type        = string
  default     = ""
}
variable "existing_private_subnet_ids" {
  type    = list(string)
  default = []
}
variable "existing_public_subnet_ids" {
  type    = list(string)
  default = []
}
variable "vpc_cidr" {
  type    = string
  default = "10.40.0.0/16"
}
variable "kubernetes_version" {
  type    = string
  default = "1.31"
}
variable "node_instance_types" {
  description = "Smallest sizes that hold the soak volume (3 pods of the API and 2 workers)."
  type        = list(string)
  default     = ["m6i.large"]
}
variable "node_count" {
  type    = number
  default = 3
}
variable "aurora_min_acu" {
  type    = number
  default = 0.5
}
variable "aurora_max_acu" {
  type    = number
  default = 4
}
variable "postgres_version" {
  type    = string
  default = "16.4"
}
variable "namespace" {
  description = "Kubernetes namespace of NexBridge (IRSA trust)."
  type        = string
  default     = "nexbridge"
}
variable "tags" {
  type    = map(string)
  default = {}
}
variable "offline_plan" {
  description = "CI: plan without AWS credentials. Never true for an apply."
  type        = bool
  default     = false
}
