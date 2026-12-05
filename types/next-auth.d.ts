import type { DefaultSession } from 'next-auth';
import type { AppRole } from '@/lib/constants';

declare module 'next-auth' {
  interface Session {
    user: {
      id: string;
      role: AppRole;
      parentId: string | null;
    } & DefaultSession['user'];
  }

  interface User {
    role?: AppRole;
    parentId?: string | null;
  }
}

declare module 'next-auth/jwt' {
  interface JWT {
    uid?: string;
    role?: AppRole;
    parentId?: string | null;
  }
}
