import { Hono } from 'hono';
import { z } from 'zod';
import { signAuthToken } from '../../lib/crypto.js';
import { AppError, UnauthorizedError } from '../../lib/errors.js';
import { prisma } from '../../lib/prisma.js';
import { requireUserAuth } from '../../middleware/auth.js';

const wxLoginSchema = z.object({
  code: z.string().trim().optional(),
  devOpenId: z.string().trim().optional(),
  nickname: z.string().trim().optional(),
  avatarUrl: z.string().trim().optional(),
});

export const miniappAuthRoutes = new Hono()
  .post('/wx-login', async (c) => {
    const body = wxLoginSchema.parse(await c.req.json());
    const enableDevAuth = process.env.ENABLE_DEV_AUTH !== 'false';

    let openId = '';
    if (body.devOpenId && enableDevAuth) {
      openId = body.devOpenId;
    } else if (body.code) {
      // 生产环境可扩展调用微信 code2session 接口换取 openId
      const appId = process.env.WECHAT_APP_ID;
      const appSecret = process.env.WECHAT_APP_SECRET;
      if (appId && appSecret && !body.code.startsWith('dev_')) {
        const resp = await fetch(
          `https://api.weixin.qq.com/sns/jscode2session?appid=${encodeURIComponent(
            appId,
          )}&secret=${encodeURIComponent(appSecret)}&js_code=${encodeURIComponent(
            body.code,
          )}&grant_type=authorization_code`,
        );
        const data = (await resp.json()) as { openid?: string; errmsg?: string };
        if (!data.openid) {
          throw new AppError(`微信登录失败: ${data.errmsg || 'code 无效'}`, 400);
        }
        openId = data.openid;
      } else if (enableDevAuth) {
        openId = `wx_dev_${body.code}`;
      }
    }

    if (!openId) {
      throw new AppError('请提供微信登录 code 或开启开发模式登录', 400);
    }

    let user = await prisma.user.findUnique({ where: { openId } });
    if (!user) {
      user = await prisma.user.create({
        data: {
          openId,
          nickname: body.nickname || '播客创作者',
          avatarUrl: body.avatarUrl || '',
        },
      });
    } else if (body.nickname && body.nickname !== user.nickname) {
      user = await prisma.user.update({
        where: { id: user.id },
        data: {
          nickname: body.nickname,
          ...(body.avatarUrl ? { avatarUrl: body.avatarUrl } : {}),
        },
      });
    }

    const token = await signAuthToken({
      sub: user.id,
      role: 'USER',
      name: user.nickname,
    });

    return c.json({ token, user });
  })
  .get('/dev-users', async (c) => {
    if (process.env.ENABLE_DEV_AUTH === 'false') {
      return c.json({ users: [] });
    }
    const users = await prisma.user.findMany({
      orderBy: { createdAt: 'asc' },
      take: 10,
      select: { id: true, openId: true, nickname: true, avatarUrl: true },
    });
    return c.json({ users });
  })
  .get('/me', requireUserAuth, async (c) => {
    const user = await prisma.user.findUnique({
      where: { id: c.get('userId') },
    });
    if (!user) throw new UnauthorizedError('用户不存在');
    return c.json({ user });
  });
