#!/bin/bash
# Seed an approved TEST_ leader for landing UI tests (usage: ADMIN_PASSWORD=... seed_landing_user.sh <username>)
BASE=$(grep EXPO_PUBLIC_BACKEND_URL /app/frontend/.env | cut -d= -f2)
U=$1
curl -s -X POST "$BASE/api/auth/register" -H 'Content-Type: application/json' \
  -d "{\"name\":\"TEST Land\",\"email\":\"$U@example.com\",\"business\":\"TEST_biz\",\"username\":\"$U\",\"password\":\"TestPass123\",\"access\":\"leader\"}" | head -c 200; echo
TOK=$(curl -s -X POST "$BASE/api/auth/login" -d "username=bbengtson&password=${ADMIN_PASSWORD:?set ADMIN_PASSWORD (see /app/memory/test_credentials.md)}" | python3 -c 'import sys,json;print(json.load(sys.stdin)["access_token"])')
curl -s -X POST "$BASE/api/admin/requests/$U/approve" -H "Authorization: Bearer $TOK" | head -c 200; echo
