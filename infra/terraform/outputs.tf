output "cluster_name" { value = aws_eks_cluster.this.name }
output "cluster_endpoint" { value = aws_eks_cluster.this.endpoint }
output "app_role_arn" {
  description = "Annotate the nexbridge service account with eks.amazonaws.com/role-arn = this."
  value       = aws_iam_role.app.arn
}
output "database_endpoint" { value = aws_rds_cluster.this.endpoint }
output "database_secret_arn" { value = aws_rds_cluster.this.master_user_secret[0].secret_arn }
output "app_secret_arn" { value = aws_secretsmanager_secret.app.arn }
output "efs_id" { value = aws_efs_file_system.data.id }
output "bucket" { value = aws_s3_bucket.data.bucket }
output "kms_key_arn" {
  description = "Security__KmsKeyId for NexBridge's data keys."
  value       = aws_kms_key.data.arn
}
