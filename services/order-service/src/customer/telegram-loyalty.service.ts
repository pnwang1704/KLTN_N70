import { Injectable, Logger, OnModuleInit, OnModuleDestroy } from '@nestjs/common';
import { CustomerService, CustomerSummary } from './customer.service';

@Injectable()
export class TelegramLoyaltyService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(TelegramLoyaltyService.name);
  private readonly token = String(process.env.TELEGRAM_BOT_TOKEN || '').trim();
  private readonly webhookUrl = String(process.env.TELEGRAM_WEBHOOK_URL || '').trim();
  private readonly webhookSecret = String(process.env.TELEGRAM_WEBHOOK_SECRET || '').trim();
  private botUsername = String(process.env.TELEGRAM_BOT_USERNAME || '').trim();
  private isPolling = false;
  private offset = 0;

  constructor(private readonly customerService: CustomerService) {}

  getBotInfo() {
    return {
      enabled: Boolean(this.token),
      mode: this.webhookUrl ? 'WEBHOOK' : 'POLLING',
      username: this.botUsername || null,
      url: this.botUsername ? `https://t.me/${this.botUsername.replace(/^@/, '')}` : null,
    };
  }

  async handleWebhookUpdate(update: any): Promise<{ ok: boolean }> {
    if (!this.token || !update) return { ok: false };
    await this.handleUpdate(update).catch((e) =>
      this.logger.warn(`Handle Telegram webhook update error: ${e?.message}`),
    );
    return { ok: true };
  }

  async onModuleInit() {
    this.customerService.setTelegramNotifier(async (chatId, text) => {
      await this.sendMessage(chatId, text);
    });

    if (!this.token) {
      this.logger.log(
        'TELEGRAM_BOT_TOKEN not set — Telegram Loyalty Bot standby (configure in .env to activate).',
      );
      return;
    }

    try {
      const meRes = await fetch(`https://api.telegram.org/bot${this.token}/getMe`);
      const meJson: any = await meRes.json();
      if (meJson?.ok && meJson?.result?.username) {
        this.botUsername = meJson.result.username;
        this.logger.log(`Telegram Loyalty Bot connected: @${this.botUsername}`);
      }
    } catch (err: any) {
      this.logger.warn(`Telegram getMe failed: ${err?.message}`);
    }

    if (this.webhookUrl) {
      // Production Multi-Replica Mode: Telegram Webhook
      try {
        const res = await fetch(`https://api.telegram.org/bot${this.token}/setWebhook`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            url: this.webhookUrl,
            ...(this.webhookSecret ? { secret_token: this.webhookSecret } : {}),
          }),
        });
        const json: any = await res.json();
        if (json?.ok) {
          this.logger.log(`Telegram Loyalty Bot running in WEBHOOK mode -> ${this.webhookUrl}`);
        } else {
          this.logger.warn(`Telegram setWebhook failed: ${json?.description || 'unknown'}`);
        }
      } catch (err: any) {
        this.logger.warn(`Telegram setWebhook error: ${err?.message}`);
      }
      return;
    }

    // Local / Single-Instance Mode: Long Polling (đảm bảo gỡ webhook cũ nếu từng bật)
    await fetch(`https://api.telegram.org/bot${this.token}/deleteWebhook`).catch(() => {});
    this.logger.log('Telegram Loyalty Bot running in LONG POLLING mode');
    this.isPolling = true;
    this.pollLoop().catch(() => {});
  }

  onModuleDestroy() {
    this.isPolling = false;
  }

  static escapeHtml(value: any): string {
    return String(value ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  async sendMessage(
    chatId: string | number,
    text: string,
    replyMarkup?: any,
  ): Promise<boolean> {
    if (!this.token) return false;
    try {
      const res = await fetch(`https://api.telegram.org/bot${this.token}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: chatId,
          text,
          parse_mode: 'HTML',
          ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
        }),
      });
      if (!res.ok) {
        const errBody = await res.text().catch(() => '');
        this.logger.warn(`Telegram sendMessage failed (${res.status}): ${errBody}`);
        // Fallback plain text nếu HTML parse lỗi (vd chứa ký tự '<' chưa escape)
        if (res.status === 400 && errBody.includes("can't parse entities")) {
          const fallbackRes = await fetch(`https://api.telegram.org/bot${this.token}/sendMessage`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              chat_id: chatId,
              text: text.replace(/<\/?[^>]+(>|$)/g, ''),
              ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
            }),
          });
          return fallbackRes.ok;
        }
        return false;
      }
      return true;
    } catch (err: any) {
      this.logger.warn(`Telegram sendMessage error: ${err?.message}`);
      return false;
    }
  }

  /**
   * Gửi thông báo vận hành nhân sự / bảng lương tới Admin/Manager qua TELEGRAM_ADMIN_CHAT_ID.
   * Bỏ qua êm nếu chưa cấu hình biến môi trường, tuyệt đối không làm lỗi luồng nghiệp vụ chính.
   */
  async sendAdminNotification(text: string): Promise<boolean> {
    const adminChatId = String(process.env.TELEGRAM_ADMIN_CHAT_ID || '').trim();
    if (!this.token || !adminChatId || !text) {
      return false;
    }
    try {
      return await this.sendMessage(adminChatId, text);
    } catch (err: any) {
      this.logger.warn(`Telegram sendAdminNotification error: ${err?.message}`);
      return false;
    }
  }

  private async answerCallbackQuery(callbackQueryId: string, text?: string) {
    if (!this.token) return;
    try {
      await fetch(`https://api.telegram.org/bot${this.token}/answerCallbackQuery`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          callback_query_id: callbackQueryId,
          text: text || '',
        }),
      });
    } catch {}
  }

  private mainMenuKeyboard() {
    return {
      inline_keyboard: [
        [
          { text: '💎 Xem điểm & Hạng thẻ', callback_data: 'VIEW_POINTS' },
          { text: '🎁 Đổi Voucher', callback_data: 'LIST_REDEEM' },
        ],
        [{ text: '📜 Lịch sử điểm', callback_data: 'VIEW_HISTORY' }],
      ],
    };
  }

  private formatCardText(c: CustomerSummary, tierCycleMonths: number): string {
    const lines = [
      `🏅 <b>THẺ THÀNH VIÊN — ${c.fullName}</b>`,
      `📱 SĐT: <code>${c.phone}</code>`,
      `⭐ Hạng hiện tại: <b>${c.tierName}</b> (Hệ số tích điểm <b>×${c.tierMultiplier}</b>)`,
      `💎 Điểm khả dụng: <b>${c.totalPoints} điểm</b>`,
      `📊 Điểm tích lũy ${tierCycleMonths} tháng gần nhất: <b>${c.cyclePoints} điểm</b>`,
    ];
    if (c.nextTierName) {
      lines.push(
        `📈 Cần thêm <b>${c.pointsToNextTier} điểm</b> để lên hạng <b>${c.nextTierName}</b>`,
      );
    } else {
      lines.push(`👑 Bạn đang ở hạng cao nhất!`);
    }
    if (c.nearestExpiryDate && c.nearestExpiryPoints > 0) {
      lines.push(
        `⏳ Lưu ý: <b>${c.nearestExpiryPoints} điểm</b> sẽ hết hạn vào ${new Date(c.nearestExpiryDate).toLocaleDateString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })}`,
      );
    }
    return lines.join('\n');
  }

  private async handleUpdate(update: any) {
    if (update.callback_query) {
      const cq = update.callback_query;
      const chatId = String(cq.message?.chat?.id || '');
      const data = String(cq.data || '');
      await this.answerCallbackQuery(cq.id);
      if (!chatId) return;

      const customer = await this.customerService.findByTelegramChatId(chatId);
      if (!customer) {
        await this.sendMessage(
          chatId,
          '⚠️ Bạn chưa liên kết số điện thoại. Vui lòng nhắn SĐT đã đăng ký (VD: <code>0901234567</code>).',
        );
        return;
      }

      const settings = await this.customerService.getSettings();

      if (data === 'VIEW_POINTS') {
        await this.sendMessage(
          chatId,
          this.formatCardText(customer, settings.tierCycleMonths),
          this.mainMenuKeyboard(),
        );
      } else if (data === 'LIST_REDEEM') {
        const rows = settings.redeemPackages.map((pkg) => [
          {
            text: `🎁 ${pkg.pointsCost} điểm → ${pkg.label}`,
            callback_data: `REDEEM:${pkg.id}`,
          },
        ]);
        await this.sendMessage(
          chatId,
          `🎁 <b>ĐỔI ĐIỂM LẤY VOUCHER</b>\nĐiểm khả dụng của bạn: <b>${customer.totalPoints} điểm</b>\nChọn gói muốn đổi bên dưới:`,
          { inline_keyboard: rows },
        );
      } else if (data.startsWith('REDEEM:')) {
        const pkgId = data.slice('REDEEM:'.length);
        try {
          await this.customerService.redeemVoucher(customer.id, pkgId);
          // CustomerService already pushes the voucher message via telegramNotifier
        } catch (err: any) {
          await this.sendMessage(
            chatId,
            `❌ ${err?.message || 'Không thể đổi voucher lúc này.'}`,
            this.mainMenuKeyboard(),
          );
        }
      } else if (data === 'VIEW_HISTORY') {
        const history = await this.customerService.getPointHistory(customer.id);
        const recent = history.slice(0, 5);
        if (recent.length === 0) {
          await this.sendMessage(chatId, '📜 Chưa có giao dịch điểm nào.', this.mainMenuKeyboard());
          return;
        }
        const lines = ['📜 <b>5 giao dịch điểm gần nhất:</b>'];
        for (const tx of recent) {
          const sign = tx.points > 0 ? `+${tx.points}` : `${tx.points}`;
          const dateStr = new Date(tx.createdAt).toLocaleDateString('vi-VN', {
            timeZone: 'Asia/Ho_Chi_Minh',
          });
          lines.push(`• ${dateStr}: <b>${sign}đ</b> — ${tx.note || tx.type}`);
        }
        await this.sendMessage(chatId, lines.join('\n'), this.mainMenuKeyboard());
      }
      return;
    }

    const msg = update.message;
    if (!msg?.chat?.id) return;
    // Chỉ xử lý tương tác Loyalty trong chat riêng (private); không spam hướng dẫn tích điểm vào nhóm quản trị
    if (msg.chat.type && msg.chat.type !== 'private') return;
    const chatId = String(msg.chat.id);
    const text = String(msg.text || '').trim();
    if (!text) return;
    const username = msg.from?.username || '';

    const settings = await this.customerService.getSettings();

    if (text === '/start') {
      const existing = await this.customerService.findByTelegramChatId(chatId);
      if (existing) {
        await this.sendMessage(
          chatId,
          this.formatCardText(existing, settings.tierCycleMonths),
          this.mainMenuKeyboard(),
        );
      } else {
        await this.sendMessage(
          chatId,
          `👋 Chào mừng bạn đến với <b>Thẻ Thành Viên Điện Tử</b>!\n\nVui lòng nhập <b>số điện thoại</b> đã đăng ký tại quầy (VD: <code>0901234567</code>) để liên kết tài khoản, xem điểm và đổi Voucher.`,
        );
      }
      return;
    }

    if (text === '/diem') {
      const customer = await this.customerService.findByTelegramChatId(chatId);
      if (!customer) {
        await this.sendMessage(chatId, '⚠️ Vui lòng nhắn SĐT của bạn trước để liên kết tài khoản.');
        return;
      }
      await this.sendMessage(
        chatId,
        this.formatCardText(customer, settings.tierCycleMonths),
        this.mainMenuKeyboard(),
      );
      return;
    }

    if (text === '/doivoucher') {
      const customer = await this.customerService.findByTelegramChatId(chatId);
      if (!customer) {
        await this.sendMessage(chatId, '⚠️ Vui lòng nhắn SĐT của bạn trước để liên kết tài khoản.');
        return;
      }
      const rows = settings.redeemPackages.map((pkg) => [
        {
          text: `🎁 ${pkg.pointsCost} điểm → ${pkg.label}`,
          callback_data: `REDEEM:${pkg.id}`,
        },
      ]);
      await this.sendMessage(
        chatId,
        `🎁 <b>ĐỔI ĐIỂM LẤY VOUCHER</b>\nĐiểm khả dụng: <b>${customer.totalPoints} điểm</b>`,
        { inline_keyboard: rows },
      );
      return;
    }

    // Nếu người dùng nhắn chuỗi giống SĐT -> tự động liên kết
    const digits = text.replace(/[^\d]/g, '');
    if (digits.length >= 9 && digits.length <= 15) {
      const linked = await this.customerService.linkTelegramByPhone(digits, chatId, username);
      if (linked) {
        await this.sendMessage(
          chatId,
          `✅ <b>Liên kết thành công!</b>\n\n${this.formatCardText(linked, settings.tierCycleMonths)}`,
          this.mainMenuKeyboard(),
        );
      } else {
        await this.sendMessage(
          chatId,
          `❌ Không tìm thấy thành viên với SĐT <code>${digits}</code>. Vui lòng đăng ký SĐT với thu ngân khi mua hàng tại quán nhé!`,
        );
      }
      return;
    }

    await this.sendMessage(
      chatId,
      'ℹ️ Dùng lệnh <code>/diem</code>, <code>/doivoucher</code> hoặc nhập <b>SĐT</b> để liên kết tài khoản thành viên.',
      this.mainMenuKeyboard(),
    );
  }

  private async pollLoop() {
    while (this.isPolling) {
      try {
        const res = await fetch(
          `https://api.telegram.org/bot${this.token}/getUpdates?timeout=25&offset=${this.offset}`,
        );
        const json: any = await res.json();
        if (json?.ok && Array.isArray(json.result)) {
          for (const upd of json.result) {
            this.offset = Math.max(this.offset, Number(upd.update_id) + 1);
            await this.handleUpdate(upd).catch((e) =>
              this.logger.warn(`Handle Telegram update error: ${e?.message}`),
            );
          }
        }
      } catch (err: any) {
        await new Promise((r) => setTimeout(r, 4000));
      }
    }
  }
}
