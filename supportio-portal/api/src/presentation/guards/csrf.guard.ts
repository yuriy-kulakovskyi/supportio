import { timingSafeEqual } from 'node:crypto';

import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import type { Request } from 'express';

import {
  CSRF_COOKIE,
  CSRF_HEADER,
  SESSION_COOKIE,
} from '@presentation/constants/session.constants';

// One value, or none: a second cookie with the same name may have been
// planted by a sibling subdomain, so it is never trusted.
export function readCookie(request: Request, name: string): string | null {
  const header = request.headers.cookie;
  if (typeof header !== 'string') return null;
  const matches = header
    .split(';')
    .map((part) => part.trim())
    .filter((part) => part.startsWith(`${name}=`));
  if (matches.length !== 1) return null;
  return matches[0].slice(name.length + 1) || null;
}

// Only a request the browser authenticates by itself, through the session
// cookie, can be forged by another site; a Bearer header or an API key
// cannot, and reads change nothing.
export function assertCsrfToken(request: Request): void {
  const safeMethod = ['GET', 'HEAD', 'OPTIONS'].includes(
    request.method.toUpperCase(),
  );
  const cookieAuth =
    request.headers.authorization === undefined &&
    readCookie(request, SESSION_COOKIE) !== null;
  if (safeMethod || !cookieAuth) return;

  const cookie = readCookie(request, CSRF_COOKIE);
  const header = request.headers[CSRF_HEADER];
  if (typeof header !== 'string' || !cookie || !safeEqual(cookie, header)) {
    throw new ForbiddenException('CSRF token is missing or invalid');
  }
}

function safeEqual(left: string, right: string): boolean {
  const leftBuffer = Buffer.from(left);
  const rightBuffer = Buffer.from(right);
  return (
    leftBuffer.length === rightBuffer.length &&
    timingSafeEqual(leftBuffer, rightBuffer)
  );
}

// For cookie routes that must work without a live session, e.g. logout.
// AuthGuard runs the same check itself.
@Injectable()
export class CsrfGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    assertCsrfToken(context.switchToHttp().getRequest<Request>());
    return true;
  }
}
