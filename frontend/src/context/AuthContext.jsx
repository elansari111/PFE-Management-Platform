import { useState, useEffect } from 'react'
import apiClient from '../services/apiClient'
import { isMockEnabled } from '../mocks'
import { signInWithGooglePopup, signOutFirebase } from '../config/firebase'
import { AuthContext } from './auth-context'

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => {
    try {
      const savedUser = typeof window !== 'undefined' ? localStorage.getItem('pfe_user') : null
      return savedUser ? JSON.parse(savedUser) : null
    } catch {
      return null
    }
  })

  const [token, setToken] = useState(() => {
    try {
      return typeof window !== 'undefined' ? localStorage.getItem('pfe_token') : null
    } catch {
      return null
    }
  })

  const [isLoading, setIsLoading] = useState(() => {
    try {
      if (isMockEnabled()) return false
      return typeof window !== 'undefined' && !!localStorage.getItem('pfe_token')
    } catch {
      return false
    }
  })

  useEffect(() => {
    let isMounted = true

    async function loadCurrentUser() {
      if (isMockEnabled()) {
        if (isMounted) setIsLoading(false)
        return
      }

      const savedToken = typeof window !== 'undefined' ? localStorage.getItem('pfe_token') : null
      if (!savedToken) {
        if (isMounted) setIsLoading(false)
        return
      }

      try {
        const response = await apiClient.get('/auth/me')
        if (isMounted) {
          setUser(response.data)
          localStorage.setItem('pfe_user', JSON.stringify(response.data))
        }
      } catch (err) {
        console.warn('Session expirée ou token invalide:', err)
        logout()
      } finally {
        if (isMounted) setIsLoading(false)
      }
    }

    loadCurrentUser()
    return () => {
      isMounted = false
    }
  }, [])

  const login = async (email, password) => {
    const response = await apiClient.post('/auth/login', { email, password })
    const { token: receivedToken, user: receivedUser } = response.data

    setToken(receivedToken)
    setUser(receivedUser)
    localStorage.setItem('pfe_token', receivedToken)
    localStorage.setItem('pfe_user', JSON.stringify(receivedUser))

    return receivedUser
  }

  const register = async (userData) => {
    const response = await apiClient.post('/auth/register', userData)
    if (response.data?.requiresVerification) {
      return response.data
    }

    const { token: receivedToken, user: receivedUser } = response.data
    setToken(receivedToken)
    setUser(receivedUser)
    localStorage.setItem('pfe_token', receivedToken)
    localStorage.setItem('pfe_user', JSON.stringify(receivedUser))
    return receivedUser
  }

  const verifyEmail = async (email, otp) => {
    const response = await apiClient.post('/auth/verify-email', { email, otp })
    const { token: receivedToken, user: receivedUser } = response.data

    setToken(receivedToken)
    setUser(receivedUser)
    localStorage.setItem('pfe_token', receivedToken)
    localStorage.setItem('pfe_user', JSON.stringify(receivedUser))
    return receivedUser
  }

  const resendVerification = async (email) => {
    const response = await apiClient.post('/auth/resend-verification', { email })
    return response.data
  }

  const loginWithGoogle = async () => {
    const { idToken } = await signInWithGooglePopup()
    try {
      const response = await apiClient.post('/auth/google', { idToken })
      const { token: receivedToken, user: receivedUser } = response.data

      setToken(receivedToken)
      setUser(receivedUser)
      localStorage.setItem('pfe_token', receivedToken)
      localStorage.setItem('pfe_user', JSON.stringify(receivedUser))

      return receivedUser
    } catch (err) {
      await signOutFirebase()
      throw err
    }
  }

  const linkGoogleAccount = async () => {
    const { idToken } = await signInWithGooglePopup()
    try {
      const response = await apiClient.post('/auth/google/link', { idToken })
      const updatedUser = response.data
      setUser(updatedUser)
      localStorage.setItem('pfe_user', JSON.stringify(updatedUser))
      return updatedUser
    } catch (err) {
      await signOutFirebase()
      throw err
    }
  }

  const logout = () => {
    setToken(null)
    setUser(null)
    try {
      localStorage.removeItem('pfe_token')
      localStorage.removeItem('pfe_user')
    } catch {
      // Ignorer
    }
    void signOutFirebase()
  }

  const updateUser = (updatedUser) => {
    setUser(updatedUser)
    try {
      localStorage.setItem('pfe_user', JSON.stringify(updatedUser))
    } catch {
      // Ignorer
    }
  }

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        isAuthenticated: !!token,
        isLoading,
        login,
        register,
        verifyEmail,
        resendVerification,
        loginWithGoogle,
        linkGoogleAccount,
        logout,
        updateUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  )
}
