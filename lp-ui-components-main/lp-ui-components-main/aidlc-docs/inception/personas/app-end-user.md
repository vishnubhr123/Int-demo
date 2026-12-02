---
id: persona:app-end-user
display-name: Application End User
---

# Application End User

The person operating a Leveraged Platform product screen that uses `lp-ui-components`
controls. For the SplitActionButton they complete a primary task in one click (for
example, "Submit and next invoice") and reach related secondary actions from the same
control. They never see the component configuration behind it.

## goals

- Complete the common action in one obvious click
- Reach alternate actions one click away under the chevron, without a separate toolbar
- Trust that selecting a menu action runs that action and nothing else

## success-measures

- The primary action is a single, clearly labelled click
- A secondary action is reachable in one open-and-select, and runs immediately
- Choosing a menu item never silently changes what the primary button does
- The control is fully operable by keyboard and announced to assistive technology

## pain-points

- Toolbars cluttered with near-duplicate buttons for related actions
- Accidental destructive clicks when actions are crowded together
- Menus that cannot be opened or navigated by keyboard or screen reader

## decision-authority

- Chooses which action to run (primary vs a specific menu item) at use time
- No authority over the control's configuration, labels, or available actions

## environment

- Desktop and tablet browsers within Leveraged Platform web apps
- Business-hours use, often over corporate network or VPN
- Includes keyboard-only and assistive-technology users

## knowledge-level

- Domain expert in their operational area (accounts payable, procurement, administration)
- Non-technical with respect to components, events, or front-end internals
- Judges the control purely on clarity of labels and predictability of behaviour
