#!/usr/bin/env bash
# Testa as permissões num Postgres local: PGUSER/PGHOST apontando para um superusuário
set -e
cd "$(dirname "$0")"
dropdb --if-exists morada_test; createdb morada_test
psql -q -d morada_test -v ON_ERROR_STOP=1 -f stub.sql -f ../migrations/001_schema.sql -f ../migrations/003_customization.sql -f ../migrations/004_area_preferences.sql -f ../migrations/005_active_tabs.sql -f ../migrations/006_areas.sql -f ../migrations/007_assistants.sql -f ../migrations/008_assistant_writes.sql -f ../migrations/009_assistant_topics.sql -f ../migrations/010_assistant_access.sql -f ../migrations/011_pin_login.sql -f ../migrations/012_area_screens.sql -f ../migrations/013_office.sql -f ../migrations/014_chat.sql -f ../migrations/015_guests.sql -f ../migrations/016_delete_messages.sql -f ../migrations/017_kanban.sql -f ../migrations/018_location.sql -f ../migrations/019_calendar.sql -f ../migrations/020_calendar_create.sql -f ../migrations/021_calendar_delete.sql -f ../migrations/022_place_address.sql -f ../migrations/023_optional_topics.sql -f ../migrations/024_finance.sql -f ../migrations/025_clear_notices.sql -f ../migrations/026_shopping.sql -f ../migrations/027_trip_retention.sql -f ../migrations/028_avatars.sql -f ../migrations/029_assistant_edit.sql
psql -q -d morada_test -f rls_test.sql 2>&1 | grep -E "ok:|FALHOU|ERROR"
