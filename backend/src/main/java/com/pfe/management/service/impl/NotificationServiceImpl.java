package com.pfe.management.service.impl;

import com.pfe.management.dto.response.NotificationResponse;
import com.pfe.management.entity.Notification;
import com.pfe.management.entity.NotificationType;
import com.pfe.management.entity.User;
import com.pfe.management.exception.ResourceNotFoundException;
import com.pfe.management.repository.NotificationRepository;
import com.pfe.management.security.CurrentUserService;
import com.pfe.management.service.NotificationService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;

@Service
@Transactional
public class NotificationServiceImpl implements NotificationService {

    private static final Logger log = LoggerFactory.getLogger(NotificationServiceImpl.class);

    private final NotificationRepository notificationRepository;
    private final CurrentUserService currentUserService;

    public NotificationServiceImpl(NotificationRepository notificationRepository,
                                   CurrentUserService currentUserService) {
        this.notificationRepository = notificationRepository;
        this.currentUserService = currentUserService;
    }

    @Override
    public void notifyUser(User user, NotificationType type, String title, String message) {
        if (user == null) {
            return;
        }
        notificationRepository.save(new Notification(user, type, title, message));
        log.info("Notification {} créée pour l'utilisateur ID : {}", type, user.getId());
    }

    @Override
    @Transactional(readOnly = true)
    public List<NotificationResponse> getMyNotifications(boolean unreadOnly) {
        Long userId = currentUserService.getCurrentUserId();
        List<Notification> notifications = unreadOnly
                ? notificationRepository.findTop100ByUserIdAndReadAtIsNullOrderByCreatedAtDesc(userId)
                : notificationRepository.findTop100ByUserIdOrderByCreatedAtDesc(userId);
        return notifications.stream().map(this::toResponse).toList();
    }

    @Override
    @Transactional(readOnly = true)
    public long getUnreadCount() {
        return notificationRepository.countByUserIdAndReadAtIsNull(currentUserService.getCurrentUserId());
    }

    @Override
    public void markAsRead(Long id) {
        Notification notification = findMine(id);
        notification.markAsRead();
        notificationRepository.save(notification);
    }

    @Override
    public void markAllAsRead() {
        List<Notification> unread = notificationRepository
                .findByUserIdAndReadAtIsNull(currentUserService.getCurrentUserId());
        unread.forEach(Notification::markAsRead);
        notificationRepository.saveAll(unread);
    }

    @Override
    public void delete(Long id) {
        notificationRepository.delete(findMine(id));
    }

    private Notification findMine(Long id) {
        return notificationRepository.findByIdAndUserId(id, currentUserService.getCurrentUserId())
                .orElseThrow(() -> new ResourceNotFoundException("Notification introuvable avec l'identifiant: " + id));
    }

    private NotificationResponse toResponse(Notification notification) {
        return new NotificationResponse(
                notification.getId(),
                notification.getType().name(),
                notification.getTitle(),
                notification.getMessage(),
                notification.isRead(),
                notification.getCreatedAt()
        );
    }
}