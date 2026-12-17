---
name: workflow
description: >-
  이 저장소의 이슈 트래커, 이슈 라벨·분류, 커밋 메시지, PR과 도메인 문서(.agents/docs/) 소비 규칙이다. 이슈·PR을
  조회·생성·분류하거나 댓글을 달고 닫을 때, 커밋하거나 PR을 작성할 때, 코드베이스를 탐색하기 전이나 산출물에 도메인 용어를
  쓸 때 사용한다.
metadata:
  internal: true
---

# 프로젝트 워크플로

## 이슈 트래커

GitHub Issues(`dungsil/otd`)에서 `gh` CLI로 이슈를 추적합니다. 상세 명령과 리뷰 답글 절차는 [references/issue-tracker.md](./references/issue-tracker.md)를 따릅니다.

## 이슈 라벨

이슈 분류 역할, 스펙 유형, 웨이파인더 유형의 트래커 라벨은 [references/issue-labels.md](./references/issue-labels.md)를 따릅니다.

## 이슈 분류

이슈와 PR의 상태 역할 분류·검증은 독립 `/triage` 스킬을 사용합니다(수동 호출 전용).

## 커밋 메시지

- Conventional Commits: `<type>(<scope>): <subject>` (`feat`, `fix`, `refactor`, `perf`, `docs`, `test`, `build`, `ci`, `chore`, `revert`)
- `subject`: 한국어 평서문, 80자 이내, 마침표 없음, 이슈 번호 미포함. `scope`는 선택(영문 소문자 모듈·도메인명).
- `body`: 변경 이유(WHY)만 줄당 120자 이내로 작성(`subject`로 충분하면 생략). 호환성 파괴는 `<type>!:`과 마이그레이션 방법 명시, `revert`는 원본 커밋 해시 명시.

## PR

- PR(GitLab은 MR) 제목은 [커밋 메시지](#커밋-메시지) 규칙을 따릅니다.
- PR 본문은 한국어로 [references/pull-request.md](./references/pull-request.md) 기준을 따릅니다.
- 리뷰 피드백을 반영해 푸시한 뒤에는 CI 통과 여부와 관계없이 바로 리뷰어에게 재리뷰를 요청합니다.

## 도메인 문서

탐색 전에 아래 문서를 읽습니다:

- `.agents/docs/GLOSSARY.md`
- `.agents/docs/adr/` (작업 영역 관련 ADR)

아직 없는 파일은 조용히 건너뛰고 미리 만들자고 제안하지 않습니다(확정 시점에 `/domain-modeling`이 지연 생성). 산출물(이슈 제목, 리팩터링 제안, 가설, 테스트 이름 등)에는 `GLOSSARY.md` 용어를 그대로 쓰고 지양 동의어로 바꾸지 않습니다. 기존 ADR과 상충하면 숨기지 말고 `ADR-NNNN(...)과 상충하지만, ... 이유로 재검토 가치가 있음` 형태로 명시합니다.
