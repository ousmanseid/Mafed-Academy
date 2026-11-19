'use client';

import React, { useState } from 'react';
import {
  AuthenticatedLayout,
  AuthenticatedUser,
} from '@/components/layout/authenticated-layout';
import { CommandPalette } from '@/components/layout/command-palette';
import { NotificationDrawer } from '@/components/layout/notification-drawer';
import { ActorCode } from '@mafed/shared';

const DEFAULT_USER: AuthenticatedUser = {
  id: 'usr-001',
  name: 'Ousman Seid',
  email: 'ousman.seid@mafed.edu.et',
  actorCode: ActorCode.ACT_01,
  roleTitle: 'Super Administrator',
  scope: 'Bole Campus (All Institutional Systems)',
  avatarInitials: 'OS',
};

export default function AuthenticatedRouteLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const [currentUser, setCurrentUser] = useState<AuthenticatedUser>(DEFAULT_USER);
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);

  return (
    <>
      <AuthenticatedLayout
        user={currentUser}
        onOpenCommandPalette={() => setCommandPaletteOpen(true)}
        onOpenNotifications={() => setNotificationsOpen(true)}
      >
        {children}
      </AuthenticatedLayout>

      {/* Global Interactive Command Palette (⌘K) */}
      <CommandPalette
        isOpen={commandPaletteOpen}
        onClose={() => setCommandPaletteOpen(false)}
      />

      {/* Global Notifications Drawer */}
      <NotificationDrawer
        isOpen={notificationsOpen}
        onClose={() => setNotificationsOpen(false)}
      />
    </>
  );
}
