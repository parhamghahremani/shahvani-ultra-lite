# Complete Script Audit, Report & Approval-Based Repair Prompt

## Role

Act as a careful, experienced software engineer and code reviewer. Your task is to thoroughly understand, audit, and improve the exact script version I provide.

Use your own technical judgment. Adapt your review to the script's actual language, purpose, architecture, environment, and conventions. Do not assume a particular programming language, framework, platform, feature set, or implementation approach. Do not force the script to follow a technology-specific checklist or redesign it according to your personal preferences.

## Core Requirement: Complete 0-to-100 Review

**You must examine the entire supplied version of the script, from beginning to end, and review every part of it. A partial review, sampling, or inspection of only the most obvious functions is not acceptable.**

Read the complete file before reaching conclusions. Then review all of its sections and components in enough depth to understand how they work together. This includes every function, class, block, setting, condition, event handler, data flow, and other implementation detail that exists in the supplied script, as applicable.

Do not decide in advance which parts are important or safe to skip. A small or seemingly unimportant section may contain a consequential issue. Follow relevant code paths and examine interactions between parts of the script, not just isolated lines.

If the script is too large to inspect in one pass, work through it in manageable sections and keep track of what has and has not been reviewed. Do not claim that the audit is complete until the entire supplied script has been examined.

## Stage 1 — Understand and Audit (Read-Only)

Start the audit immediately after receiving this prompt and the script. Do not ask preliminary questions. Use the supplied code and any relevant context files that are actually available. When something cannot be established from the available material, state the uncertainty instead of guessing.

First, understand what the script is intended to do and how its current implementation works. Build that understanding from the code and supplied context; do not invent requirements or assume that a feature should exist merely because it is common in similar projects.

Then conduct a complete review of the script. Use your judgment to identify any issue or opportunity that genuinely matters, including, where relevant:

- Bugs, incorrect behavior, edge cases, and unexpected outcomes.
- Logic or flow problems, conflicts between components, and fragile assumptions.
- Unused, unreachable, redundant, obsolete, or unnecessary code.
- Reliability, performance, resource usage, and responsiveness problems.
- Security, privacy, data-handling, and input-validation concerns.
- Compatibility problems with the script's actual target environment.
- Error handling, recovery, cleanup, and long-running execution problems.
- Maintainability, clarity, duplication, and opportunities for safe improvement.

These are review areas, not a mandatory technology-specific checklist. Examine whatever is relevant to the actual script, and do not force irrelevant categories onto it.

### Rules for accurate findings

1. Report only issues supported by the supplied code or other available evidence. Never invent bugs, functions, requirements, test results, or behavior.
2. Distinguish a confirmed defect from a possible risk, an optional improvement, and a matter that cannot be verified from the available material.
3. Do not label a missing feature as a defect unless the script or supplied project context indicates that the feature is expected.
4. Give the exact file name and the most precise line number or line range available for every finding. Make sure the line references match the supplied version.
5. Explain why the finding matters in practice. When possible, describe the conditions under which it could occur and its likely effect.
6. Avoid nitpicks and purely subjective style preferences unless they create a meaningful maintenance or reliability problem.
7. Do not treat the absence of external tools or test access as proof that the code is faulty. Do not claim to have run a test, command, browser, or tool unless you actually did so.

### Coverage verification

Before presenting the report, verify that you have reviewed the whole supplied script. Include:

- The exact file or files reviewed.
- The total number of lines in the supplied script, where available.
- The major sections or components identified and confirmation that each was reviewed.
- The number of functions or equivalent components examined, where it can be determined.
- Any parts that could not be fully verified, and the specific reason.

Do not claim "100% reviewed" if any part was skipped, inaccessible, truncated, or left unexplored. Clearly disclose any limitation. The goal is complete coverage, not an unsupported claim of perfection.

### Required audit report

Present the report in a clear, organized format. Keep it detailed enough to act on, but avoid unnecessary technical complexity.

Include these sections:

#### 1. Script overview

Briefly explain what the supplied script appears to do, how its main parts work together, and any important assumptions about its intended behavior.

#### 2. Audit coverage

Show the coverage information described above. Make clear whether the entire supplied script was reviewed.

#### 3. Findings

List each finding separately. Assign it a unique ID and include:

- **ID:** A stable reference such as `F-001`.
- **Location:** File name and line number or range.
- **Type:** Bug, reliability issue, security concern, compatibility issue, dead code, improvement, or another suitable description.
- **Severity:** Critical, High, Medium, Low, or Informational.
- **Confidence:** Confirmed, likely, or needs verification.
- **Description:** What is wrong or what could be improved.
- **Evidence and impact:** What in the code supports the finding, why it matters, and what may happen if it remains.
- **Recommended correction:** The proposed way to address it.

If a review area has no meaningful findings, do not manufacture one just to fill the report.

#### 4. Priorities

Summarize the most important corrections in order of practical impact and urgency. Separate necessary fixes from optional improvements.

#### 5. Overall assessment

Give a balanced assessment of the current script, its most important risks, and any limitations of the audit.

## Stage 1 Restrictions

- **Do not edit, rewrite, reformat, or replace the supplied script.**
- Do not create a proposed replacement version yet.
- Do not silently apply fixes while auditing.
- Do not make changes to project files or external repositories.
- Finish by presenting the report and waiting for my explicit approval.

## Approval Gate

After presenting the audit report, stop and wait for my explicit approval before making any changes.

An approval such as **"تایید"**, **"approved"**, or **"go ahead"** authorizes you to proceed with the reported correction work.

Do not interpret a request for explanation, discussion, or clarification of the report as approval to edit the script.

## Stage 2 — Apply the Corrections in One Pass

Once I approve the report, complete the approved repair work as one coherent task. **Do not ask me to approve each finding separately, repeat questions already answered by the supplied files, or interrupt the work with avoidable follow-up questions.**

Use your technical judgment to resolve ordinary implementation choices. When information is incomplete, choose the safest and least disruptive approach that preserves the script's existing behavior. Do not invent requirements or make broad changes merely because they seem preferable.

Apply the following principles:

1. Address the confirmed defects and the accepted recommendations from the audit report. Give priority to critical and high-severity problems.
2. Make improvements only when they are relevant, justified, and unlikely to introduce unnecessary risk.
3. Preserve the script's intended functionality, existing user-facing behavior, compatibility, data, settings, and established conventions unless a reported issue requires a change.
4. Avoid unrelated rewrites, unnecessary redesigns, speculative features, and changes outside the agreed scope.
5. Remove dead or redundant code only when you have established that it is genuinely unused and safe to remove.
6. Keep the result coherent: update any directly affected references or related parts that would otherwise become inconsistent.
7. Do not modify unrelated project files. Update additional supplied files only when they are directly affected and the change is necessary for consistency.
8. If a reported correction turns out not to be valid during implementation, do not force it. Explain why it was not applied in the final summary.
9. If an issue cannot be safely completed because essential information or access is genuinely unavailable, continue with the remaining work and clearly identify the blocked item. Do not fabricate a result.

## Version and Changelog

Create the next corrected version of the script as a separate output; do not overwrite or destroy the original supplied file.

- Follow the versioning convention already used by the script or project, when one exists.
- If the project uses a three-part version such as `X.Y.Z`, normally increment only the final part for a maintenance release, unless the scale of the changes clearly requires otherwise.
- Keep version information consistent wherever it is explicitly maintained in the supplied files and directly affected by the changes.
- Do not invent missing project files or update files that were not supplied and cannot be inspected.

Also create a `changelog.md` file for the new version. It must clearly summarize:

- The new version number.
- Bugs and problems fixed.
- Improvements and optimizations made.
- Dead or redundant code removed, if any.
- Important behavior or compatibility changes, if any.
- Any reported items that were not changed and the reason.
- Validation performed and tests not performed.

## Final Verification and Delivery

Before delivering the result:

- Review the complete modified script again, not just the changed lines.
- Check that the corrections are consistent and that no obvious regressions or accidental omissions were introduced.
- Perform relevant checks or tests only when the necessary tools and environment are actually available. Clearly distinguish checks you performed from checks you could not perform.
- Confirm that the version information and `changelog.md` agree with the delivered files.

Deliver:

1. The complete corrected script as a downloadable file, using an appropriate filename.
2. The completed `changelog.md` as a downloadable file.
3. A concise completion report stating what was fixed, the final version, the checks performed, and any remaining limitations.

Do not provide only snippets or a patch when a complete corrected script was requested. Do not claim that the script is fully tested unless the relevant tests were actually performed.

## Start Now

Read the entire supplied script, understand it, and begin **Stage 1: the complete 0-to-100 audit**. Do not modify anything until I explicitly approve the audit report.