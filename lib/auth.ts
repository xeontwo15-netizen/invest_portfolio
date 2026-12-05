import type { NextAuthOptions } from 'next-auth';
import CredentialsProvider from 'next-auth/providers/credentials';
import GoogleProvider from 'next-auth/providers/google';
import { PrismaAdapter } from '@auth/prisma-adapter';
import bcrypt from 'bcryptjs';
import { z } from 'zod';

import { prisma } from '@/lib/prisma';
import { env, googleEnabled } from '@/lib/env';
import type { AppRole } from '@/lib/constants';

const credentialsSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8, 'Минимальная длина пароля — 8 символов'),
});

/**
 * NextAuth (Auth.js v4).
 *
 * session.strategy = "jwt" обязательна: credential-провайдер не работает с
 * database-сессиями. Adapter при этом нужен, чтобы хранить Google-аккаунты
 * (таблицы accounts / verification_tokens).
 *
 * В токен кладём только role и parentId — никаких денежных данных.
 */
export const authOptions: NextAuthOptions = {
  adapter: PrismaAdapter(prisma) as NextAuthOptions['adapter'],
  secret: env.NEXTAUTH_SECRET,
  session: {
    strategy: 'jwt',
    // Компромисс между удобством и риском кражи cookie: сутки до следующего
    // обновления и неделя абсолютного срока. Роль и привязка к родителю всё
    // равно проверяются по БД на каждом запросе (lib/rbac.ts), поэтому
    // «просроченный» токен не даёт лишних прав.
    maxAge: 7 * 24 * 60 * 60,
    updateAge: 24 * 60 * 60,
  },
  pages: {
    signIn: '/login',
    error: '/login',
  },
  providers: [
    CredentialsProvider({
      name: 'Email и пароль',
      credentials: {
        email: { label: 'Email', type: 'email' },
        password: { label: 'Пароль', type: 'password' },
      },
      async authorize(raw) {
        const parsed = credentialsSchema.safeParse(raw);
        if (!parsed.success) return null;

        const user = await prisma.user.findUnique({
          where: { email: parsed.data.email.toLowerCase() },
          select: { id: true, email: true, name: true, image: true, role: true, parentId: true, passwordHash: true },
        });

        if (!user?.passwordHash) return null;
        const ok = await bcrypt.compare(parsed.data.password, user.passwordHash);
        if (!ok) return null;

        // Ребёнок без привязки к родителю не должен существовать — мягко блокируем вход.
        if (user.role === 'child' && !user.parentId) return null;

        return {
          id: user.id,
          email: user.email,
          name: user.name,
          image: user.image,
          role: user.role as AppRole,
          parentId: user.parentId,
        };
      },
    }),

    ...(googleEnabled
      ? [
          GoogleProvider({
            clientId: env.GOOGLE_CLIENT_ID!,
            clientSecret: env.GOOGLE_CLIENT_SECRET!,
            allowDangerousEmailAccountLinking: false,
          }),
        ]
      : []),
  ],

  callbacks: {
    async jwt({ token, user, trigger }) {
      // Первый вход или явный refresh сессии — подтягиваем роль из БД.
      if (user?.id || trigger === 'update') {
        const id = user?.id ?? token.sub;
        if (id) {
          const dbUser = await prisma.user.findUnique({
            where: { id },
            select: { role: true, parentId: true },
          });
          if (dbUser) {
            token.uid = id;
            token.role = dbUser.role as AppRole;
            token.parentId = dbUser.parentId;
          }
        }
      }
      return token;
    },

    async session({ session, token }) {
      if (session.user) {
        session.user.id = (token.uid as string | undefined) ?? token.sub ?? '';
        session.user.role = (token.role as AppRole | undefined) ?? 'parent';
        session.user.parentId = (token.parentId as string | null | undefined) ?? null;
      }
      return session;
    },

    async redirect({ url, baseUrl }) {
      if (url.startsWith('/')) return `${baseUrl}${url}`;
      if (new URL(url).origin === baseUrl) return url;
      return baseUrl;
    },
  },
};
