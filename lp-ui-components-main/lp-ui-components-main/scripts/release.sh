#!/bin/bash
set -e

# Usage: ./scripts/release.sh [major|minor|patch]
# Creates a changelog entry, bumps version, builds, publishes to GitHub Packages, and pushes a git tag.

RELEASE_TYPE=${1:-patch}

if [[ "$RELEASE_TYPE" != "major" && "$RELEASE_TYPE" != "minor" && "$RELEASE_TYPE" != "patch" ]]; then
  echo "❌ Usage: ./scripts/release.sh [major|minor|patch]"
  exit 1
fi

# Ensure working directory is clean
if [[ -n "$(git status --porcelain)" ]]; then
  echo "❌ Working directory is not clean. Commit or stash changes first."
  exit 1
fi

# Ensure on main branch
BRANCH=$(git rev-parse --abbrev-ref HEAD)
if [[ "$BRANCH" != "main" && "$BRANCH" != "master" ]]; then
  echo "⚠️  You are on branch '$BRANCH', not main/master. Continue? (y/n)"
  read -r CONFIRM
  if [[ "$CONFIRM" != "y" ]]; then
    echo "Aborted."
    exit 1
  fi
fi

# Get current and new version
CURRENT_VERSION=$(node -p "require('./package.json').version")
npm version "$RELEASE_TYPE" --no-git-tag-version > /dev/null
NEW_VERSION=$(node -p "require('./package.json').version")

echo "📦 Releasing: $CURRENT_VERSION → $NEW_VERSION ($RELEASE_TYPE)"

# Generate changelog entry from git log since last tag
LAST_TAG=$(git describe --tags --abbrev=0 2>/dev/null || echo "")
if [[ -n "$LAST_TAG" ]]; then
  COMMITS=$(git log "$LAST_TAG"..HEAD --pretty=format:"- %s" --no-merges)
else
  COMMITS=$(git log --pretty=format:"- %s" --no-merges)
fi

TODAY=$(date +%Y-%m-%d)

# Build the new changelog entry into a temp file
CHANGELOG_ENTRY_FILE=$(mktemp)
{
  echo "## [$NEW_VERSION] - $TODAY"
  echo ""
  echo "$COMMITS"
  echo ""
} > "$CHANGELOG_ENTRY_FILE"

# Insert the new entry before the first existing versioned "## [x.y.z]" heading
# (skips ## [Unreleased] so the new version lands between Unreleased and prior versions)
TEMP_CHANGELOG=$(mktemp)
if grep -q "^## \[[0-9]" CHANGELOG.md; then
  awk -v entryfile="$CHANGELOG_ENTRY_FILE" '
    BEGIN { done=0 }
    /^## \[[0-9]/ && !done {
      while ((getline line < entryfile) > 0) print line
      close(entryfile)
      print ""
      done=1
    }
    { print }
  ' CHANGELOG.md > "$TEMP_CHANGELOG"
  mv "$TEMP_CHANGELOG" CHANGELOG.md
else
  # No existing version entries — append after file content
  echo "" >> CHANGELOG.md
  cat "$CHANGELOG_ENTRY_FILE" >> CHANGELOG.md
fi
rm -f "$CHANGELOG_ENTRY_FILE"

echo "📝 Changelog updated"

# Run tests
echo "🧪 Running tests..."
npm run test

# Build
echo "🔨 Building..."
npm run build

# Commit and tag
git add package.json CHANGELOG.md
git commit -m "release: v$NEW_VERSION"
git tag -a "v$NEW_VERSION" -m "v$NEW_VERSION"

# Publish to GitHub Packages
echo "🚀 Publishing to GitHub Packages..."
npm publish

# Push commit and tag
git push
git push --tags

echo "✅ Published @procurementpartners/lp-ui-components@$NEW_VERSION"
