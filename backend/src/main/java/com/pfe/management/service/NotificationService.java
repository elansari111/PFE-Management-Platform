package com.pfe.management.service;

import com.pfe.management.dto.response.NotificationResponse;
import com.pfe.management.entity.NotificationType;
import com.pfe.management.entity.User;

import java.util.List;

public interface NotificationService {

    /** Crée une notification pour un utilisateur (ne fait rien si l'utilisateur est nul). */
    void notifyUser(User user, NotificationType type, String title, String message);

    /** Notifications de l'utilisateur connecté, de la plus récente à la plus ancienne. */
    List<NotificationResponse> getMyNotifications(boolean unreadOnly);

    long getUnreadCount();

    void markAsRead(Long id);

    void markAllAsRead();

    void delete(Long id);
}