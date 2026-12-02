---
steering-version: 1.0.0
inclusion: auto
description: Atlassian Jira and Confluence integration rules for AI-DLC workflows
---

# Atlassian Integration for AI-DLC

## Overview

This project uses the `mcp-atlassian` MCP server to connect directly to Jira and Confluence during AI-DLC workflows. This eliminates manual copy-paste of specs, stories, and documentation.

## Setup (One-Time)

1. Create an API token at https://id.atlassian.com/manage-profile/security/api-tokens
2. Configure `.kiro/settings/mcp.json` with your Atlassian credentials:

```json
{
  "mcpServers": {
    "mcp-atlassian": {
      "command": "uvx",
      "args": ["mcp-atlassian"],
      "env": {
        "JIRA_URL": "https://your-instance.atlassian.net",
        "JIRA_USERNAME": "your.email@company.com",
        "JIRA_API_TOKEN": "your_api_token",
        "CONFLUENCE_URL": "https://your-instance.atlassian.net/wiki",
        "CONFLUENCE_USERNAME": "your.email@company.com",
        "CONFLUENCE_API_TOKEN": "your_api_token"
      },
      "disabled": false,
      "autoApprove": []
    }
  }
}
```

3. Verify connection by asking Kiro to fetch a known Jira issue or Confluence page.

## AI-DLC Integration Points

### Inception Phase
- Workspace Detection: Check Jira epic for linked stories and status
- Requirements Analysis: Pull PRD and spec pages from Confluence
- User Stories: Read existing Jira stories, create new ones, update status
- Reverse Engineering: Pull technical design docs from Confluence

### Construction Phase
- Code Generation: Reference Jira acceptance criteria directly
- Build and Test: Update Jira story status as tasks complete

### Operations Phase
- Deployment: Update Jira tickets with deployment status

## Usage Patterns

When a user provides a Jira ticket or Confluence URL:
1. Use `jira_get_issue` to pull issue details, description, acceptance criteria
2. Use `confluence_get_page` to pull full page content from wiki
3. Use `jira_search` with JQL to find related stories
4. Use `confluence_search` with CQL to find related docs


## Content Ingestion & Conversion

### Format Selection

| Source Content | Target Format | File Extension |
|---------------|---------------|----------------|
| Confluence spec/PRD page | Markdown | `.md` |
| Confluence technical design | Markdown | `.md` |
| Jira epic + child stories | Markdown | `.md` |
| Confluence page with diagrams | Markdown + Mermaid | `.md` |
| API contract / OpenAPI spec | YAML or JSON | `.yaml` / `.json` |
| SQL DDL / migration scripts | SQL | `.sql` |
| C# interface definitions | C# | `.cs` |

### Conversion Rules

1. Confluence HTML → clean GitHub-flavored markdown
2. Preserve original section numbering and hierarchy
3. Every converted file must include metadata header (Source, Page ID, Space, Last Updated, Pulled On)
4. Code blocks: Confluence macros → fenced markdown with language tag
5. Tables: Confluence `<table>` → markdown tables
6. Jira issues → structured markdown with key, summary, type, status, description, acceptance criteria
7. File naming: kebab-case from page title (e.g., `calculation-engine-spec.md`)
8. File location: workspace root (not in `aidlc-docs/`)

### Conversion Workflow

When a user says "pull [X] from Jira/Confluence":
1. Fetch raw content via MCP tools (preferred) or REST API fallback
2. Convert from HTML storage format / Jira fields to clean markdown
3. Write to workspace as `.md` file with metadata header
4. Confirm to user: file name, line count, section summary
5. Proceed with AI-DLC workflow if requested

## Canonical Statements

Use these exact patterns to trigger the Atlassian → AI-DLC pipeline:

```
Using AI-DLC, pull and verify [Confluence URL or page title]
Using AI-DLC, pull and verify [JIRA-KEY]
Using AI-DLC, pull and build [Confluence URL or page title]
Using AI-DLC, pull and build [JIRA-KEY]
```

| Statement | Pull | Convert | Verify | Build |
|-----------|------|---------|--------|-------|
| `pull and verify` | ✅ | ✅ | ✅ AI-DLC Inception | ❌ |
| `pull and build` | ✅ | ✅ | ✅ AI-DLC Inception | ✅ AI-DLC Construction |

## Prerequisites

1. `.kiro/settings/mcp.json` configured with valid Atlassian credentials
2. `uvx` installed (`brew install uv` on macOS)
3. Workspace has AI-DLC rule details in `.kiro/aws-aidlc-rule-details/`

## Important Notes

- NEVER use webFetch for Atlassian URLs — they require authentication
- MCP tools are preferred; REST API via curl is the fallback
- Extract Confluence page ID from URL path (number after `/pages/`)
