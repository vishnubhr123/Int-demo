# Unit Test Execution — Icon Expansion

## Run Unit Tests

### 1. Execute All Unit Tests
```bash
npx vitest --run
```

### 2. Execute Icon-Specific Tests Only
```bash
npx vitest --run src/components/atoms/Icon/Icon.test.tsx
```

### 3. Review Test Results
- **Expected**: 26 tests pass, 0 failures (2 test files)
- **Test Coverage**: Icon component covers:
  - FA CSS class rendering (fa-sharp, fa-solid/regular/light/thin, fa-{name})
  - All size tiers (sm/md/lg/xl) with correct CSS custom properties
  - Color via CSS custom property
  - Accessibility (aria-hidden for decorative, role=img + aria-label for semantic)
  - className prop pass-through
  - Style prop pass-through
  - Variant prop (solid, regular, light, thin)
  - Alias resolution (close→xmark, refresh→arrows-rotate, etc.)
  - Arbitrary FA icon names (mug-hot, rocket, etc.)
  - All legacy ICON_MAP entries still renderable

### 4. Fix Failing Tests
If tests fail:
1. Review test output for assertion mismatches
2. Check that `injectFA.ts` handles the `document` mock correctly in jsdom
3. Verify CSS class construction in `Icon.tsx` matches expected patterns
4. Rerun: `npx vitest --run`
