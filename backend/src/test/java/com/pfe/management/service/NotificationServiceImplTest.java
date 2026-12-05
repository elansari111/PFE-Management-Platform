package com.pfe.management.service;

import com.pfe.management.dto.response.NotificationResponse;
import com.pfe.management.entity.Notification;
import com.pfe.management.entity.NotificationType;
import com.pfe.management.entity.Role;
import com.pfe.management.entity.User;
import com.pfe.management.exception.ResourceNotFoundException;
import com.pfe.management.repository.NotificationRepository;
import com.pfe.management.security.CurrentUserService;
import com.pfe.management.service.impl.NotificationServiceImpl;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.util.List;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class NotificationServiceImplTest {

    private static final Long USER_ID = 7L;

    @Mock
    private NotificationRepository notificationRepository;

    @Mock
    private CurrentUserService currentUserService;

    @InjectMocks
    private NotificationServiceImpl notificationService;

    private User user;

    @BeforeEach
    void setUp() {
        user = new User("Salma", "Benali", "salma@example.com", "hash", Role.STUDENT);
    }

    @Test
    @DisplayName("Crée une notification non lue pour l'utilisateur")
    void shouldCreateNotification() {
        notificationService.notifyUser(user, NotificationType.TASK_ASSIGNED, "Nouvelle tâche", "Une tâche vous a été assignée.");

        ArgumentCaptor<Notification> captor = ArgumentCaptor.forClass(Notification.class);
        verify(notificationRepository).save(captor.capture());
        Notification saved = captor.getValue();
        assertThat(saved.getUser()).isSameAs(user);
        assertThat(saved.getType()).isEqualTo(NotificationType.TASK_ASSIGNED);
        assertThat(saved.getTitle()).isEqualTo("Nouvelle tâche");
        assertThat(saved.isRead()).isFalse();
    }

    @Test
    @DisplayName("Ignore la création quand l'utilisateur est nul")
    void shouldIgnoreNullUser() {
        notificationService.notifyUser(null, NotificationType.SYSTEM, "Titre", "Message");

        verify(notificationRepository, never()).save(any(Notification.class));
    }

    @Test
    @DisplayName("Liste uniquement les notifications non lues quand demandé")
    void shouldListUnreadNotifications() {
        when(currentUserService.getCurrentUserId()).thenReturn(USER_ID);
        Notification unread = new Notification(user, NotificationType.DELIVERABLE_REVIEWED, "Livrable validé", "Votre livrable a été validé.");
        when(notificationRepository.findTop100ByUserIdAndReadAtIsNullOrderByCreatedAtDesc(USER_ID))
                .thenReturn(List.of(unread));

        List<NotificationResponse> result = notificationService.getMyNotifications(true);

        assertThat(result).hasSize(1);
        assertThat(result.get(0).getType()).isEqualTo("DELIVERABLE_REVIEWED");
        assertThat(result.get(0).isRead()).isFalse();
    }

    @Test
    @DisplayName("Retourne le nombre de notifications non lues")
    void shouldCountUnread() {
        when(currentUserService.getCurrentUserId()).thenReturn(USER_ID);
        when(notificationRepository.countByUserIdAndReadAtIsNull(USER_ID)).thenReturn(3L);

        assertThat(notificationService.getUnreadCount()).isEqualTo(3L);
    }

    @Test
    @DisplayName("Marque une notification comme lue")
    void shouldMarkAsRead() {
        when(currentUserService.getCurrentUserId()).thenReturn(USER_ID);
        Notification notification = new Notification(user, NotificationType.SYSTEM, "Titre", "Message");
        when(notificationRepository.findByIdAndUserId(5L, USER_ID)).thenReturn(Optional.of(notification));

        notificationService.markAsRead(5L);

        assertThat(notification.isRead()).isTrue();
        verify(notificationRepository).save(notification);
    }

    @Test
    @DisplayName("Refuse de marquer une notification introuvable ou d'un autre utilisateur")
    void shouldRejectUnknownNotification() {
        when(currentUserService.getCurrentUserId()).thenReturn(USER_ID);
        when(notificationRepository.findByIdAndUserId(99L, USER_ID)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> notificationService.markAsRead(99L))
                .isInstanceOf(ResourceNotFoundException.class);
    }

    @Test
    @DisplayName("Marque toutes les notifications comme lues")
    void shouldMarkAllAsRead() {
        when(currentUserService.getCurrentUserId()).thenReturn(USER_ID);
        Notification first = new Notification(user, NotificationType.SYSTEM, "A", "Message A");
        Notification second = new Notification(user, NotificationType.SYSTEM, "B", "Message B");
        when(notificationRepository.findByUserIdAndReadAtIsNull(USER_ID)).thenReturn(List.of(first, second));

        notificationService.markAllAsRead();

        assertThat(first.isRead()).isTrue();
        assertThat(second.isRead()).isTrue();
        verify(notificationRepository).saveAll(List.of(first, second));
    }

    @Test
    @DisplayName("Supprime une notification de l'utilisateur")
    void shouldDeleteNotification() {
        when(currentUserService.getCurrentUserId()).thenReturn(USER_ID);
        Notification notification = new Notification(user, NotificationType.SYSTEM, "Titre", "Message");
        when(notificationRepository.findByIdAndUserId(5L, USER_ID)).thenReturn(Optional.of(notification));

        notificationService.delete(5L);

        verify(notificationRepository).delete(notification);
    }
}