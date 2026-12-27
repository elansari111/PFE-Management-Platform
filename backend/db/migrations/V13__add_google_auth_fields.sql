-- V13__add_google_auth_fields.sql
-- Ajout du support de l'authentification Google (Firebase Auth) sur la table users.
-- Migration non destructive : préserve les comptes, mots de passe, rôles et relations existants.
-- Note de réversibilité (rollback manuel si nécessaire après vérification qu'aucun password NULL ne subsiste) :
--   ALTER TABLE users DROP INDEX uq_users_firebase_uid;
--   ALTER TABLE users DROP COLUMN firebase_uid;
--   ALTER TABLE users DROP COLUMN avatar_url;

ALTER TABLE users
    ADD COLUMN firebase_uid VARCHAR(128) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NULL,
    ADD COLUMN avatar_url VARCHAR(500) NULL,
    MODIFY COLUMN password VARCHAR(255) NULL;

ALTER TABLE users
    ADD CONSTRAINT uq_users_firebase_uid UNIQUE (firebase_uid);
