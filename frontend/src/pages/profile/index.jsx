import { useState } from 'react'
import { User, Lock, Save, CheckCircle2, Link2 } from 'lucide-react'
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
  useToast,
} from '../../components/ui'
import { GoogleAuthButton } from '../../components/auth'
import { profileService } from '../../features/profile'
import { useAuth } from '../../context/useAuth'

const ROLE_LABELS = {
  ADMIN: 'Administrateur',
  SUPERVISOR: 'Encadrant',
  STUDENT: 'Étudiant',
}

const ROLE_VARIANT = {
  ADMIN: 'primary',
  SUPERVISOR: 'accent',
  STUDENT: 'default',
}

function formatDate(value) {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  return date.toLocaleDateString('fr-FR')
}

function ProfileInfoCard({ user, onUpdated }) {
  const toast = useToast()
  const [firstName, setFirstName] = useState(user.firstName || '')
  const [lastName, setLastName] = useState(user.lastName || '')
  const [errors, setErrors] = useState({})
  const [isSaving, setIsSaving] = useState(false)

  const validate = () => {
    const nextErrors = {}
    const first = firstName.trim()
    const last = lastName.trim()
    if (first.length < 2 || first.length > 100) {
      nextErrors.firstName = 'Le prénom doit comporter entre 2 et 100 caractères.'
    }
    if (last.length < 2 || last.length > 100) {
      nextErrors.lastName = 'Le nom doit comporter entre 2 et 100 caractères.'
    }
    setErrors(nextErrors)
    return Object.keys(nextErrors).length === 0
  }

  const handleSubmit = async (event) => {
    event.preventDefault()
    if (!validate()) return

    setIsSaving(true)
    try {
      const updated = await profileService.updateProfile({ firstName, lastName }, user)
      onUpdated(updated)
      toast.success('Profil mis à jour', 'Vos informations ont été enregistrées.')
    } catch (err) {
      toast.error('Mise à jour impossible', err.message || "L'opération a échoué.")
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <User className="h-5 w-5" aria-hidden="true" />
          Informations personnelles
        </CardTitle>
        <CardDescription>Modifiez votre prénom et votre nom. L’email et le rôle sont gérés par l’administrateur.</CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          <div className="grid gap-4 sm:grid-cols-2">
            <Input
              label="Prénom"
              name="firstName"
              value={firstName}
              onChange={(event) => setFirstName(event.target.value)}
              error={errors.firstName}
              required
            />
            <Input
              label="Nom"
              name="lastName"
              value={lastName}
              onChange={(event) => setLastName(event.target.value)}
              error={errors.lastName}
              required
            />
          </div>

          <Input label="Adresse email" name="email" value={user.email || ''} disabled readOnly />

          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm text-slate-600">
            <span className="flex items-center gap-2">
              Rôle :
              <Badge variant={ROLE_VARIANT[user.role] || 'default'}>
                {ROLE_LABELS[user.role] || user.role || '—'}
              </Badge>
            </span>
            <span>Membre depuis le {formatDate(user.createdAt)}</span>
          </div>

          <div className="flex justify-end">
            <Button type="submit" isLoading={isSaving} leftIcon={<Save className="h-4 w-4" />}>
              Enregistrer
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  )
}

function PasswordCard() {
  const toast = useToast()
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [errors, setErrors] = useState({})
  const [isSaving, setIsSaving] = useState(false)

  const validate = () => {
    const nextErrors = {}
    if (!currentPassword) {
      nextErrors.currentPassword = 'Le mot de passe actuel est obligatoire.'
    }
    if (newPassword.length < 8) {
      nextErrors.newPassword = 'Le nouveau mot de passe doit comporter au moins 8 caractères.'
    } else if (newPassword === currentPassword) {
      nextErrors.newPassword = "Le nouveau mot de passe doit être différent de l'ancien."
    }
    if (confirmPassword !== newPassword) {
      nextErrors.confirmPassword = 'La confirmation ne correspond pas au nouveau mot de passe.'
    }
    setErrors(nextErrors)
    return Object.keys(nextErrors).length === 0
  }

  const handleSubmit = async (event) => {
    event.preventDefault()
    if (!validate()) return

    setIsSaving(true)
    try {
      await profileService.changePassword({ currentPassword, newPassword })
      setCurrentPassword('')
      setNewPassword('')
      setConfirmPassword('')
      setErrors({})
      toast.success('Mot de passe modifié', 'Votre nouveau mot de passe est actif.')
    } catch (err) {
      toast.error('Changement impossible', err.message || "L'opération a échoué.")
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Lock className="h-5 w-5" aria-hidden="true" />
          Mot de passe
        </CardTitle>
        <CardDescription>Choisissez un mot de passe d’au moins 8 caractères.</CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          <Input
            label="Mot de passe actuel"
            name="currentPassword"
            type="password"
            autoComplete="current-password"
            value={currentPassword}
            onChange={(event) => setCurrentPassword(event.target.value)}
            error={errors.currentPassword}
            required
          />
          <div className="grid gap-4 sm:grid-cols-2">
            <Input
              label="Nouveau mot de passe"
              name="newPassword"
              type="password"
              autoComplete="new-password"
              value={newPassword}
              onChange={(event) => setNewPassword(event.target.value)}
              error={errors.newPassword}
              required
            />
            <Input
              label="Confirmer le mot de passe"
              name="confirmPassword"
              type="password"
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(event) => setConfirmPassword(event.target.value)}
              error={errors.confirmPassword}
              required
            />
          </div>

          <div className="flex justify-end">
            <Button type="submit" isLoading={isSaving} leftIcon={<Lock className="h-4 w-4" />}>
              Changer le mot de passe
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  )
}

function GoogleLinkCard({ user, onLinkGoogle }) {
  const toast = useToast()
  const [isLinking, setIsLinking] = useState(false)

  const handleLink = async () => {
    setIsLinking(true)
    try {
      await onLinkGoogle()
      toast.success(
        'Compte Google associé',
        'Vous pouvez désormais vous connecter avec Google ou avec votre mot de passe.',
      )
    } catch (err) {
      toast.error('Association impossible', err.message || "L'association Google a échoué.")
    } finally {
      setIsLinking(false)
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Link2 className="h-5 w-5" aria-hidden="true" />
          Connexion Google
        </CardTitle>
        <CardDescription>
          Associez votre compte Google ({user.email}) pour vous connecter en un clic tout en conservant votre rôle et vos accès.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {user.hasGoogleLinked ? (
          <div className="flex items-center gap-2 text-sm font-medium text-emerald-600 dark:text-emerald-400">
            <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
            <span>Votre compte Google est déjà associé à ce profil.</span>
          </div>
        ) : (
          <div className="max-w-xs">
            <GoogleAuthButton
              onClick={handleLink}
              isLoading={isLinking}
              label="Associer mon compte Google"
            />
          </div>
        )}
      </CardContent>
    </Card>
  )
}

export function ProfilePage() {
  const auth = useAuth()
  const user = auth?.user

  if (!user) return null

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      <div>
        <h1 className="text-2xl font-bold text-[#1E3A8A] tracking-tight">Mon profil</h1>
        <p className="text-sm text-slate-500 mt-1">
          Gérez vos informations personnelles et la sécurité de votre compte.
        </p>
      </div>

      <ProfileInfoCard key={user.id} user={user} onUpdated={auth.updateUser} />
      {user.hasPassword !== false && <PasswordCard />}
      <GoogleLinkCard user={user} onLinkGoogle={auth.linkGoogleAccount} />
    </div>
  )
}

export default ProfilePage