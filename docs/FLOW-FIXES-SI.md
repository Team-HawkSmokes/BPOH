# Website flow fixes — 2026-12-17

Branch: `fix/maleesha-bpoh`.

Steps 01–10 හි manual fixes පරීක්ෂා කර රඳවාගෙන, පවතින working tree එකෙන් ඉදිරියට වැඩ කළා. Logout styles `app/globals.css` තුළ එක් තැනක පමණක් ඇත.

මෙම application එක candidate කෙනෙකුට jobs සෙවීමට සහ apply කිරීමටත්, employer කෙනෙකුට jobs සහ applicants කළමනාකරණයටත්, admin කෙනෙකුට verification සහ moderation සඳහාත් භාවිත වන remote BPO recruitment platform එකකි.

## නිවැරදි කළ ගැටලු

| ID | ගැටලුව සහ නිවැරදි කිරීම |
| --- | --- |
| F01 | Session checks නිසා login rate limit පිරීම: `auth/me` සඳහා වෙනම සීමාවක් යොදා ඇත. Login සඳහා තිබූ දැඩි සීමාව තබා ඇත. |
| F02 | Access token අවසන් වූ විට නැවත login ඉල්ලීම: page navigation සහ API proxy සඳහා session renewal එක් කර ඇත. Supabase Auth මගින් refresh token rotate කර HTTP-only cookies යාවත්කාලීන කරයි. Concurrent refresh calls එකම in-flight request එක බෙදාගනී. Backend signed CSRF check සහ proxy origin checks ක්‍රියාත්මකයි. |
| F03 | Logout සොයාගැනීමට නොහැකි වීම සහ HTTP 204 පසු cookies ඉතිරි වීම: desktop/mobile navigation තුළ Logout ඇත; proxy එක successful logout පසු cookies මකා දමයි. |
| F04 | Login වූ පසුවත් public header එකේ Sign in පෙන්වීම: signed-in user සඳහා My dashboard සහ Logout පෙන්වයි. |
| F05 | Candidate/employer mobile navigation අසම්පූර්ණ වීම: සියලු roles සඳහා සම්පූර්ණ menu drawer ලබා දී ඇත. |
| F06 | Workspace profile වෙනස්කම් save නොවීම: profile PATCH සහ workspace PUT වෙන් කර නිවැරදි endpoint භාවිත කරයි. Saves පිළිවෙළට සිදුවන නිසා පරණ request එකකින් අලුත් edits overwrite නොවේ. Failed changes තබාගෙන Retry save ලබාදෙයි. |
| F07 | Records තිබෙන විට server pages crash විය හැකි date imports: server/client දෙකටම භාවිත කළ හැකි date helper module එකකට ගෙන ගොස් ඇත. |
| F08 | Mobile profile horizontal overflow: grid columns සහ hidden upload input styles නිවැරදි කර ඇත. |
| F09 | Duplicate profile progress: desktop/mobile දෙකේම අමතර Stepper ඉවත් කර එක section selector එකක් සහ කෙටි current-step text එකක් තබා ඇත. |
| F10 | Candidate notification preferences තුළ employer events: role එකට අදාළ events පමණක් පෙන්වයි. |
| F11 | Employer pipeline bars සඳහා styles නොමැති වීම: bar layout සහ styles එක් කර ඇත. |
| F12 | Backend දෝෂ logout ලෙස සැලකීම සහ return path නැති වීම: 401 වෙනම හසුරුවයි; local return path රඳවාගනී; signed-in login/register dashboard වෙත යවයි. Auth provider 429/temporary errors session-invalid ලෙස නොසලකයි. MFA session check එකේ temporary failures සඳහාත් retry ඇත. Explicit account switching තවම ලබාගත හැක. |

## පරීක්ෂණ

- `pnpm test`: tests **241 pass** (shared 69, API 102, web 70).
- `pnpm lint`, `pnpm typecheck`, `git diff --check`: pass.
- `pnpm build`: API සහ frontend production builds pass (Google font ලබාගැනීමට network access සහිතව).
- `e2e/session-flow.spec.ts` Chromium/Chrome: **13 pass, 2 skip**. 375px, 768px, 1440px public navigation සහ roles තුනේ layout menus; සැබෑ candidate login, session reads 16, signed-in header, login/register redirects, cross-role guards, navigation/API refresh, refresh-token rotation, HTTP-only cookies, profile/settings layouts සහ HTTP 204 logout cookie cleanup ඇතුළත්.
- මේ pass එකේ candidate save ordering, failed-save retry සහ නිවැරදි workspace endpoint unit regression tests මගින් verify කළා. කලින් browser pass එකේ synthetic development candidate සඳහා workspace persistence ද verify කළා.
- Employer/admin mobile Logout පරීක්ෂා කළේ දැනට තිබෙන layout previews තුළය. එය එම roles වල සැබෑ login හෝ database-backed business flow verification එකක් නොවේ.
- මුල් browser evidence: `/tmp/bpoh-fixed-flows/report.json` සහ screenshots. අලුත් regression suite repository එකේ `e2e/session-flow.spec.ts` තුළ ඇත. Generated browser reports/results Git ignore කර ඇත.
- Existing `e2e/workspace.spec.ts` හි අඩු වී තිබූ `signInAs` import එකත් නිවැරදි කළා.

## තවම තිබෙන verification සීමා

- Employer/admin සැබෑ accounts සහ සුදුසු records භාවිතයෙන් applicant processing, moderation, verification සහ pipeline end-to-end පරීක්ෂා කළ යුතුය. ඒ සඳහා privileges වෙනස් කර නැත.
- මේ test pass එකේ අලුත් registration/email verification cycle එක නැවත ක්‍රියාත්මක කර නැත; පවතින verified synthetic development candidate භාවිත කර ඇත.
- Vitest තුළ canvas implementation පිළිබඳ non-failing jsdom warning එකක් ඇත.
- Build එකේ configured Google font download සඳහා network අවශ්‍ය වේ.
- පැරණි seeded marketplace/application suites සඳහා local seed accounts/jobs අවශ්‍යයි. Hosted database reset/seed නොකරන නිසා එම suites ධාවනය කළේ නැහැ. මෙය fixture/environment සීමාවකි.
- Full populated employer/admin detail pages සහ pipeline business flows සඳහා authorized role accounts/data අවශ්‍යයි; layout pass එක ඒවායේ authentication verification ලෙස සැලකිය නොහැක.

## අතින් පරීක්ෂා කිරීම

1. Candidate account එකෙන් `/login` හරහා පිවිස dashboard → applications → profile → saved jobs → settings යන්න. එක් එක් page එකේ නැවත login නොඉල්ලන බව බලන්න.
2. Public home එකට යද්දී My dashboard සහ Logout පෙන්වන බව බලන්න. Signed-in `/login` සහ `/register` dashboard වෙත යා යුතුයි.
3. Profile Workspace පියවරේ test data edit කර All changes saved එනතුරු සිට reload කර persistence බලන්න. Network tab එකේ workspace save request එක PUT `/api/backend/candidate/workspace` විය යුතුයි.
4. වේගයෙන් edits කිහිපයක් කර save order බලන්න. Network temporarily offline කර failed save message බලන්න; online පසු Retry save කරන්න.
5. DevTools Application → Cookies තුළ `rb_access` පමණක් ඉවත් කර protected page reload කරන්න. Refresh හරහා නැවත login නොකර page එක ලැබිය යුතුයි. Cookie values copy/share නොකරන්න.
6. 375px, 768px සහ desktop widths වල profile overflow නොමැති බවත් menu drawer එකෙන් Saved jobs, Settings සහ Logout වෙත යා හැකි බවත් බලන්න.
7. Logout ක්‍රියාත්මක කර HTTP 204 පසු `rb_access`, `rb_refresh`, `rb_csrf` මැකී ඇති බව බලන්න. Protected page එකක් විවෘත කළොත් return path සහිත login වෙත යා යුතුයි.
8. Authorized employer/admin accounts තිබේ නම් සාමාන්‍ය MFA හරහා login කර ඔවුන්ගේ menus, dashboard records, detail pages සහ logout පරීක්ෂා කරන්න. වෙනත් role workspace එකට ප්‍රවේශය නොලැබිය යුතුයි.

Playwright සඳහා `BPOH_E2E_CANDIDATE_EMAIL/PASSWORD`, `BPOH_E2E_EMPLOYER_EMAIL/PASSWORD`, `BPOH_E2E_ADMIN_EMAIL/PASSWORD` environment variables තුළ approved test credentials සපයන්න. Files/commits තුළ secrets දාන්න එපා. Credentials නොමැති role tests පැහැදිලිව skip වේ. MFA-enabled role accounts සඳහා MFA සාමාන්‍ය පරිදි අතින් verify කරන්න; automated suite සඳහා MFA disable කරන්න එපා.

```sh
E2E_BASE_URL=http://localhost:3000 PLAYWRIGHT_CHROMIUM_CHANNEL=chrome pnpm exec playwright test e2e/session-flow.spec.ts --project=chromium
```

## Run කිරීම

Repository root එකේ `pnpm dev` ක්‍රියාත්මක කරන්න. Frontend: `http://localhost:3000`; backend: `http://localhost:4000`.

Development email test කරන විට Mailpit වෙනම terminal එකක ක්‍රියාත්මක කර තබන්න:

```sh
mailpit --listen 127.0.0.1:8025 --smtp 127.0.0.1:1025
```

දැනටමත් server/Mailpit ක්‍රියාත්මක නම් දෙවන copy එකක් start නොකරන්න. අදාළ terminal එකේ Ctrl+C මගින් නවතා පසුව restart කරන්න.

මෙම fixes සඳහා hosted migrations, production data changes, mock mode හෝ security bypass එකක් එක් කර නැත. Environment files/credentials commit කර නැත; changes push හෝ merge කර නැත.

## Review සඳහා file inventory

මෙය පවතින manual fixes ඇතුළු අවසාන working tree එකේ inventory එකයි.

### Modified files

- `.gitignore`
- `apps/api/src/__tests__/auth-routes.test.ts`
- `apps/api/src/__tests__/rate-limit.test.ts`
- `apps/api/src/app.ts`
- `apps/api/src/middleware/rate-limit.ts`
- `apps/api/src/routes/auth.ts`
- `apps/web/app/admin/verifications/[id]/page.tsx`
- `apps/web/app/api/backend/[...path]/route.ts`
- `apps/web/app/candidate/applications/[id]/page.tsx`
- `apps/web/app/candidate/profile/ProfileEditor.tsx`
- `apps/web/app/employer/applicants/[id]/page.tsx`
- `apps/web/app/employer/dashboard/page.tsx`
- `apps/web/app/globals.css`
- `apps/web/app/jobs/[slug]/JobActions.tsx`
- `apps/web/app/login/LoginForm.tsx`
- `apps/web/app/login/page.tsx`
- `apps/web/app/mfa/MfaForm.tsx`
- `apps/web/app/register/page.tsx`
- `apps/web/components/layout/Header.tsx`
- `apps/web/components/layout/SideNav.tsx`
- `apps/web/components/layout/WorkspaceLayout.tsx`
- `apps/web/components/layout/__tests__/layout.test.tsx`
- `apps/web/components/settings/SettingsPanels.tsx`
- `apps/web/lib/server-api.ts`
- `apps/web/lib/use-api.ts`
- `apps/web/middleware.ts`
- `apps/web/next.config.ts`
- `apps/web/styles/controls.css`
- `apps/web/styles/pages.css`
- `apps/web/styles/workspace.css`
- `e2e/workspace.spec.ts`
- `playwright.config.ts`

### Newly created files

- `apps/web/app/api/session/refresh/route.ts`
- `apps/web/app/session-unavailable/page.tsx`
- `apps/web/components/layout/LogoutButton.tsx`
- `apps/web/lib/__tests__/mfa-session.test.tsx`
- `apps/web/lib/__tests__/profile-save.test.tsx`
- `apps/web/lib/__tests__/proxy-session.test.ts`
- `apps/web/lib/__tests__/server-auth.test.ts`
- `apps/web/lib/__tests__/session.test.ts`
- `apps/web/lib/date-format.ts`
- `apps/web/lib/session-server.ts`
- `apps/web/lib/session.ts`
- `docs/FLOW-FIXES-SI.md`
- `e2e/session-flow.spec.ts`
