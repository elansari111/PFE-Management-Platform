package com.pfe.management.service;

import com.pfe.management.dto.request.ChangePasswordRequest;
import com.pfe.management.dto.request.UpdateProfileRequest;
import com.pfe.management.dto.response.UserResponse;
import com.pfe.management.entity.Role;
import com.pfe.management.entity.User;
import com.pfe.management.exception.BusinessRuleException;
import com.pfe.management.exception.ResourceNotFoundException;
import com.pfe.management.repository.UserRepository;
import com.pfe.management.security.JwtService;
import com.pfe.management.service.impl.AuthServiceImpl;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.crypto.password.PasswordEncoder;

import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class AuthServiceProfileTest {

    private static final String EMAIL = "salma@example.com";

    @Mock
    private UserRepository userRepository;

    @Mock
    private PasswordEncoder passwordEncoder;

    @Mock
    private JwtService jwtService;

    @Mock
    private AuthenticationManager authenticationManager;

    @InjectMocks
    private AuthServiceImpl authService;

    private User user;

    @BeforeEach
    void setUp() {
        user = new User("Salma", "Benali", EMAIL, "hash-actuel", Role.STUDENT);
    }

    @Test
    @DisplayName("Met à jour le prénom et le nom en supprimant les espaces superflus")
    void shouldUpdateProfile() {
        when(userRepository.findByEmail(EMAIL)).thenReturn(Optional.of(user));
        when(userRepository.save(any(User.class))).thenAnswer(invocation -> invocation.getArgument(0));

        UserResponse response = authService.updateProfile(EMAIL, new UpdateProfileRequest("  Salma  ", " El Idrissi "));

        assertThat(response.getFirstName()).isEqualTo("Salma");
        assertThat(response.getLastName()).isEqualTo("El Idrissi");
        assertThat(response.getEmail()).isEqualTo(EMAIL);
        assertThat(response.getRole()).isEqualTo("STUDENT");
    }

    @Test
    @DisplayName("Refuse la mise à jour du profil si l'utilisateur est introuvable")
    void shouldRejectProfileUpdateForUnknownUser() {
        when(userRepository.findByEmail(EMAIL)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> authService.updateProfile(EMAIL, new UpdateProfileRequest("Salma", "Benali")))
                .isInstanceOf(ResourceNotFoundException.class);

        verify(userRepository, never()).save(any(User.class));
    }

    @Test
    @DisplayName("Change le mot de passe quand l'ancien est correct")
    void shouldChangePassword() {
        when(userRepository.findByEmail(EMAIL)).thenReturn(Optional.of(user));
        when(passwordEncoder.matches("ancien-mdp", "hash-actuel")).thenReturn(true);
        when(passwordEncoder.matches("nouveau-mdp-123", "hash-actuel")).thenReturn(false);
        when(passwordEncoder.encode("nouveau-mdp-123")).thenReturn("hash-nouveau");

        authService.changePassword(EMAIL, new ChangePasswordRequest("ancien-mdp", "nouveau-mdp-123"));

        assertThat(user.getPassword()).isEqualTo("hash-nouveau");
        verify(userRepository).save(user);
    }

    @Test
    @DisplayName("Refuse le changement si le mot de passe actuel est incorrect")
    void shouldRejectWrongCurrentPassword() {
        when(userRepository.findByEmail(EMAIL)).thenReturn(Optional.of(user));
        when(passwordEncoder.matches("mauvais-mdp", "hash-actuel")).thenReturn(false);

        assertThatThrownBy(() -> authService.changePassword(EMAIL, new ChangePasswordRequest("mauvais-mdp", "nouveau-mdp-123")))
                .isInstanceOf(BusinessRuleException.class)
                .hasMessageContaining("incorrect");

        verify(userRepository, never()).save(any(User.class));
    }

    @Test
    @DisplayName("Refuse un nouveau mot de passe identique à l'ancien")
    void shouldRejectSamePassword() {
        when(userRepository.findByEmail(EMAIL)).thenReturn(Optional.of(user));
        when(passwordEncoder.matches("ancien-mdp", "hash-actuel")).thenReturn(true);

        assertThatThrownBy(() -> authService.changePassword(EMAIL, new ChangePasswordRequest("ancien-mdp", "ancien-mdp")))
                .isInstanceOf(BusinessRuleException.class)
                .hasMessageContaining("différent");

        verify(userRepository, never()).save(any(User.class));
    }
}