package com.pfe.management.service;

import com.pfe.management.dto.request.ChangePasswordRequest;
import com.pfe.management.dto.request.LoginRequest;
import com.pfe.management.dto.request.RegisterRequest;
import com.pfe.management.dto.request.UpdateProfileRequest;
import com.pfe.management.dto.response.AuthResponse;
import com.pfe.management.dto.response.UserResponse;

public interface AuthService {
    AuthResponse register(RegisterRequest request);
    AuthResponse login(LoginRequest request);
    UserResponse getCurrentUser(String email);
    UserResponse updateProfile(String email, UpdateProfileRequest request);
    void changePassword(String email, ChangePasswordRequest request);
}