#!/usr/bin/env bash
# Хуки Claude Code: работаем только в main.
# start: перейти на свежий main (облачная сессия стартует в своей ветке claude/...) и сообщить время по Братиславе.
# stop: всё закоммичено → rebase на origin/main → push в main.
cd "$(dirname "${BASH_SOURCE[0]}")/../.." || exit 0
input=$(cat)
active=false
printf '%s' "$input" | grep -q '"stop_hook_active": *true' && active=true
# Код 2 возвращает сообщение Claude и не даёт закончить ответ.
# Повторный сбой (Claude уже продолжает из-за хука) только сообщается, чтобы не зациклиться.
fail() { echo "$1" >&2; $active && exit 0; exit 2; }

case "$1" in
start)
  branch=$(git branch --show-current)
  if [[ "$branch" == claude/* ]]; then
    { git fetch -q origin && git switch -q -C main origin/main; } 2>/dev/null \
      || echo "ВНИМАНИЕ: не удалось перейти на origin/main — сделай это вручную по CLAUDE.md."
  else
    git pull -q --rebase --autostash origin main 2>/dev/null \
      || { git rebase --abort 2>/dev/null; echo "ВНИМАНИЕ: не удалось подтянуть origin/main — сделай git pull origin main."; }
  fi
  echo "Сейчас $(TZ=Europe/Bratislava date '+%Y-%m-%d %H:%M') по Братиславе. Ветка: $(git branch --show-current)."
  ;;
stop)
  [ -z "$(git status --porcelain)" ] \
    || fail "Есть незакоммиченные изменения: закоммить по правилам CLAUDE.md."
  [ "$(git branch --show-current)" = main ] || exit 0
  # Нечего пушить — сеть не трогаем.
  [ -n "$(git log origin/main..HEAD --oneline 2>/dev/null)" ] || exit 0
  git pull -q --rebase origin main 2>/dev/null \
    || { git rebase --abort 2>/dev/null; fail "Конфликт с origin/main: объедини обе версии, ничего не выбрасывая, и закоммить."; }
  git push -q origin HEAD:main 2>/dev/null \
    || fail "Push в main отклонён: действуй по CLAUDE.md, force не использовать."
  ;;
esac
exit 0
