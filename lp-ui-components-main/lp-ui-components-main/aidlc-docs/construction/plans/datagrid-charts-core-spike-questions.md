# Technical Spike — Questions (datagrid-charts-core)

The product design screenshot (context menu: Copy, Copy with Headers, separator, Chart Range, Export; Chart Range
submenu with all 12 chart groups) is now the reference for FR-07. Two things in it need a decision, and two spike
checks are still open.

## Question 1
The product design shows **no "Chart all rows" item** in the context menu. FR-08 (from your answer on 2026-10-08:
"user can right click get chart all row, but main focus is to select the cells") adds one. What should happen?

A) Keep FR-08 — add "Chart all rows" below Chart Range (the menu then differs from the product design)
B) Drop FR-08 — match the product design exactly; users select cells (Ctrl+A selects everything) then Chart Range
C) Keep FR-08 but off by default — a grid turns it on through config
D) Other (please describe after [Answer]: tag below)

[Answer]: A — from chat 2026-10-08: "yes keep chart all rows" (FR-08 stays; built in Unit 2)

## Question 2
In **Spike → Web Component Shadow Dom**, after selecting cells → right-click → Chart Range → any type:

A) The chart window opens and its panels (Settings / Data / Format) and the menu look styled correctly
B) The chart window opens but looks unstyled or broken (please attach a screenshot)
C) The chart window does not open
D) Other (please describe after [Answer]: tag below)

[Answer]: 

## Question 3
With your license key in a local `.env` (`VITE_AG_GRID_LICENSE_KEY=...`, already gitignored) and Storybook restarted,
click **Open nightingale chart (license check)**:

A) No watermark, no license warning in the browser console
B) Watermark or license warning appears (please paste the console message)
C) I do not have the key yet — will check later
D) Other (please describe after [Answer]: tag below)

[Answer]: 
