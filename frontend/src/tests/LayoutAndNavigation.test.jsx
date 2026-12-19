import { render, screen, waitFor } from '@testing-library/react'
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { MemoryRouter } from 'react-router-dom'
import { AppRoutes } from '../routes'
import { AuthProvider } from '../context'
import { ToastProvider } from '../components/ui'
import { setMockMode } from '../mocks'

describe('Layout and Navigation System - Phase 3', () => {
  beforeEach(() => {
    setMockMode(true)
    // Simuler un utilisateur connecté pour les tests de layout
    localStorage.setItem('pfe_token', 'mock-token-test')
    localStorage.setItem(
      'pfe_user',
      JSON.stringify({
        id: 1,
        firstName: 'Mohamed',
        lastName: 'El Amrani',
        email: 'mohamed@student.universite.ma',
        role: 'SUPERVISOR',
      }),
    )
  })

  afterEach(() => {
    setMockMode(null)
    localStorage.clear()
  })

  const renderWithProviders = (initialEntries = ['/']) => {
    return render(
      <MemoryRouter initialEntries={initialEntries}>
        <ToastProvider>
          <AuthProvider>
            <AppRoutes />
          </AuthProvider>
        </ToastProvider>
      </MemoryRouter>,
    )
  }

  it('rend le Layout principal et navigue vers le tableau de bord par défaut', async () => {
    renderWithProviders(['/'])

    // Vérification de la marque (desktop & mobile drawer)
    const brandElements = screen.getAllByText('PFE Platform')
    expect(brandElements.length).toBeGreaterThan(0)

    // Vérification des liens de navigation principaux
    const dashboardLinks = screen.getAllByText('Tableau de bord')
    expect(dashboardLinks.length).toBeGreaterThan(0)

    const projectLinks = screen.getAllByText('Projets')
    expect(projectLinks.length).toBeGreaterThan(0)

    const taskLinks = screen.getAllByText('Tâches')
    expect(taskLinks.length).toBeGreaterThan(0)

    const deliverableLinks = screen.getAllByText('Livrables')
    expect(deliverableLinks.length).toBeGreaterThan(0)

    const aiLinks = screen.getAllByText('AI Encadrant')
    expect(aiLinks.length).toBeGreaterThan(0)

    // Vérification du contenu du Dashboard
    expect(screen.getByText(/Bonjour, Mohamed/i)).toBeInTheDocument()

    await waitFor(() => {
      expect(screen.getByText('Total Projets')).toBeInTheDocument()
      expect(screen.getByText('Projets En Cours')).toBeInTheDocument()
      expect(screen.getByText('Projets Validés / Finis')).toBeInTheDocument()
      expect(screen.getByText('En Attente / Proposés')).toBeInTheDocument()
    })
  })

  it('affiche la page Projets complète avec la liste des sujets', async () => {
    renderWithProviders(['/projects'])

    await waitFor(() => {
      expect(screen.getByText('Gestion des Projets PFE')).toBeInTheDocument()
      expect(screen.getByRole('button', { name: /Nouveau Projet/i })).toBeInTheDocument()
    })

    // Attendre la fin du chargement asynchrone avant de terminer le test
    const items = await screen.findAllByText(/Plateforme PFE avec CI\/CD/i, {}, { timeout: 3000 })
    expect(items.length).toBeGreaterThan(0)
  })

  it('refuse la gestion des utilisateurs à un encadrant par URL directe', () => {
    renderWithProviders(['/users'])
    expect(screen.getByText('Accès refusé')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Utilisateurs' })).not.toBeInTheDocument()
  })
  it('masque la création de projets aux étudiants', async () => {
    const user = JSON.parse(localStorage.getItem('pfe_user'))
    localStorage.setItem('pfe_user', JSON.stringify({ ...user, role: 'STUDENT' }))
    renderWithProviders(['/projects'])
    await screen.findAllByText(/Plateforme PFE avec CI\/CD/i)
    expect(screen.queryByRole('button', { name: /Nouveau Projet/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Utilisateurs' })).not.toBeInTheDocument()
  })
  it('affiche la page 404 lors de la navigation vers une URL inconnue', () => {
    renderWithProviders(['/une-route-inexistante'])

    expect(screen.getByText('Erreur 404')).toBeInTheDocument()
    expect(screen.getByText('Page Introuvable')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Retour au Tableau de bord/i })).toBeInTheDocument()
  })
})
