# Backend MVP (Auth + Attempts)

Tento backend pokrýva:

- login s `bcrypt`
- JWT access token
- refresh token (httpOnly cookie)
- RBAC (`STUDENT`, `PROFESSOR`)
- ukladanie pokusov študenta
- prehľad študentských pokusov a základných štatistík

## Rýchly štart

1. Skopíruj `.env.example` na `.env`
2. Spusť PostgreSQL (lokálne alebo Docker)
3. Nainštaluj závislosti
4. Spusť migrácie
5. Spusť dev server

### PostgreSQL cez Docker

```bash
docker run --name dp-postgres \
	-e POSTGRES_PASSWORD=postgres \
	-e POSTGRES_DB=dp_webapp \
	-p 5432:5432 -d postgres:16
```

alebo cez pripravený compose súbor:

```bash
docker compose up -d
```

## Endpoints

- `POST /auth/login`
- `POST /auth/refresh`
- `POST /auth/logout`
- `GET /auth/me`
- `POST /tests/:id/attempts` (len STUDENT)
- `GET /students/me/attempts` (len STUDENT)
- `GET /students/attempts` (len PROFESSOR)

## Poznámka

Pre MVP sa používa PostgreSQL (`DATABASE_URL=postgresql://...`).

Hesla na testovanie
-- Ak ešte nemáš pgcrypto (kvôli bcrypt hashovaniu v SQL):
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- Všetci budú mať heslo: Test1234!
INSERT INTO "User" ("id", "email", "passwordHash", "fullName", "role", "createdAt", "updatedAt")
VALUES
  ('55555555-5555-5555-5555-555555555555', 'student1@dp.local', crypt('Test1!', gen_salt('bf')), 'Student 1', 'STUDENT', NOW(), NOW()),
  ('22222222-2222-2222-2222-222222222222', 'student2@dp.local', crypt('Test2!', gen_salt('bf')), 'Student 2', 'STUDENT', NOW(), NOW()),
  ('33333333-3333-3333-3333-333333333333', 'student3@dp.local', crypt('Test3!', gen_salt('bf')), 'Student 3', 'STUDENT', NOW(), NOW()),
  ('44444444-4444-4444-4444-444444444444', 'student4@dp.local', crypt('Test4!', gen_salt('bf')), 'Student 4', 'STUDENT', NOW(), NOW()),
  ('11111111-1111-1111-1111-111111111111', 'prof1@dp.local',    crypt('profesor', gen_salt('bf')), 'Profesor 1', 'PROFESSOR', NOW(), NOW());