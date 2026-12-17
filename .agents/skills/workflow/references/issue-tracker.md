# 이슈 트래커: GitHub

GitHub Issues를 사용하며 `gh` CLI로 작업합니다(origin 원격이 없으면 `-R <owner>/<repo>` 명시).

## 기본 명령

- 생성: `gh issue create --title "..." --body "..."` (여러 줄은 heredoc 또는 `--body-file`)
- 조회·목록: `gh issue view <n> --json number,title,body,labels,comments` / `gh issue list --state open --json number,title,body,labels,comments --jq '[.[] | {number, title, body, labels: [.labels[].name], comments: [.comments[].body]}]'`
- 하위 이슈 연결: `gh issue create --parent <parent> ...` 또는 `gh issue edit <parent> --add-sub-issue <child>` (`gh` 2.94+). 구버전은 `gh api --method POST repos/<owner>/<repo>/issues/<parent>/sub_issues -F sub_issue_id=<child-db-id>` (숫자형 `.id`), 미지원 시 본문 첫머리 `Part of #<parent>`.
- 블로킹: `gh issue create --blocked-by <n>,<n>` / `gh issue edit <child> --add-blocked-by <blocker>` (`gh` 2.94+; 구버전은 `gh api --method POST repos/<owner>/<repo>/issues/<child>/dependencies/blocked_by -F issue_id=<blocker-db-id>`, 미지원 시 `선행 이슈: #<n>`). 열린 블로커 수: `gh api repos/<owner>/<repo>/issues/<n> --jq .issue_dependencies_summary.blocked_by` (`gh issue view --json blockedBy`는 닫힌 항목 포함이므로 `select(.state == "OPEN")` 필터 필수).
- 댓글·라벨·담당·닫기: `gh issue comment <n> --body "..." [--attach <file>]`, `gh issue edit <n> --add-label "..."`/`--remove-label "..."` (없는 라벨은 `gh label create "..."` 선행), `gh issue edit <n> --add-assignee @me`. 닫을 때는 반드시 `gh issue comment` 후 `gh issue close` 실행(이미 닫힌 이슈에서 `close --comment`는 댓글이 조용히 유실됨).
- 세션 첫 `gh issue create` 전 `gh repo view --json nameWithOwner`로 대상 저장소를 확인합니다(`dungsil/skills`·포크 업스트림 등록 방지).

## 이슈 분류 표면으로서의 Pull Request

**PRs as a request surface: no.** _(외부 PR을 기능 요청으로 취급하면 `yes`로 변경; `/triage`가 참조. `yes`일 때는 `gh pr view <n>` 후 `gh pr view <n> --comments`(비-TTY는 본문 미출력), `gh pr diff <n>`, 외부 PR 목록은 `gh api --paginate 'repos/{owner}/{repo}/pulls?state=open' --jq '.[] | select(.author_association | IN("OWNER","MEMBER","COLLABORATOR") | not) | {number, title, author: .user.login, author_association, labels: [.labels[].name]}'`. `#n` 공유 번호 공간이므로 `gh pr view n` 후 실패 시 `gh issue view n` 확인.)_

## PR 리뷰 스레드 답글

인라인 리뷰 지적은 일반 PR 코멘트로 몰아 달지 말고 원 스레드에 답합니다(요약 리뷰만 일반 PR 코멘트):

1. 루트 스레드 조회: `gh api --paginate repos/{owner}/{repo}/pulls/<pr>/comments --jq '.[] | select(.in_reply_to_id == null) | {id, path, line, original_line, body}'`
2. 답글(REST 우선): `gh api --method POST repos/{owner}/{repo}/pulls/<pr>/comments/<comment-id>/replies -F body=@<file>` (`gh pr review --comment`·새 리뷰 코멘트 생성 금지; GraphQL `addPullRequestReviewThreadReply`는 pending 리뷰에 붙을 수 있어 REST 우선).
3. 확인: `in_reply_to_id == <comment-id>` 확인.
4. 해결(resolve): GraphQL `reviewThreads`에서 `comments.nodes[].databaseId == <comment-id>`인 스레드 `id`(`PRRT_...`, 코멘트 `PRRC_...` 아님)를 찾아 `resolveReviewThread(input: {threadId})` 호출 후 `isResolved: true` 확인.

### 리뷰 반영 흐름 (중간 확인 없이 끝까지)

1. 지적별 반영(가능하면 재현 테스트 선행) → 관련 빌드·테스트 통과 → 커밋.
2. `git ls-remote origin refs/heads/<branch>`로 head 변동 확인(움직였으면 푸시 중단 후 보고) → 일반 푸시(force push 금지).
3. 지적마다 원 스레드 답글·해결 → `gh pr edit <pr> --add-reviewer <리뷰어>` 후 `gh pr view <pr> --json reviewRequests` 확인 → 사용자에게 일괄 보고.
4. 승인이어도 자동 병합 금지, 동의 불가 항목은 스레드에 이유만 답하고 미해결 상태로 진행(방향 자체가 모호할 때만 1개 질문).

## 위키 게시 및 웨이파인더

- **위키**: `gh repo view --json hasWikiEnabled,url` 확인 후 활성화 시 `<url>.wiki.git`을 `mktemp -d`에 클론해 `<주제-slug>.md` 커밋·푸시 후 삭제. 비활성화·실패 시 브랜치 커밋 대신 새 이슈로 게시.
- **웨이파인더**: 맵은 `유형:지도` 단일 이슈(`참고 사항`/`지금까지의 결정`/`구체화 전 항목`), 하위 티켓은 하위 이슈 연결 + `유형:조사|프로토타입|논의|작업`. 프런티어는 `gh api --paginate repos/{owner}/{repo}/issues/<map>/sub_issues --jq '.[] | select(.state == "open" and (.assignees | length) == 0 and .issue_dependencies_summary.blocked_by == 0) | "#\(.number) \(.title)"'`의 첫 항목(미지원 시 체크리스트 기준). 첫 쓰기로 `--add-assignee @me`, 해결 시 댓글+종료 후 맵의 `지금까지의 결정` 갱신.
