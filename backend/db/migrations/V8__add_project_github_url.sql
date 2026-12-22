-- V8__add_project_github_url.sql
-- Ajout du lien vers le dépôt GitHub du projet PFE

ALTER TABLE projects
    ADD COLUMN github_url VARCHAR(300) NULL AFTER end_date;
