const { Routes } = require("discord.js");

function parseAccentColorInt(color) {
  const raw = String(color || "").trim();
  const hex = raw.startsWith("#") ? raw.slice(1) : raw;
  if (!/^[0-9a-fA-F]{6}$/.test(hex)) return null;
  return parseInt(hex, 16);
}

function parseEmojiToComponent(emoji) {
  if (!emoji) return null;
  const s = String(emoji).trim();
  if (/^\d{17,20}$/.test(s)) {
    return null;
  }
  const m = s.match(/^<a?:(\w+):(\d+)>$/);
  if (m) {
    return { id: m[2], name: m[1], animated: s.startsWith("<a:") };
  }
  return { name: s };
}

function isWellFormedUrl(url) {
  const s = String(url || "").trim();
  if (!s) return false;
  if (!/^https?:\/\//i.test(s)) return false;
  try {
    new URL(s);
    return true;
  } catch {
    return false;
  }
}

function sanitizeV2Components(components) {
  const stripEmoji = (obj) => {
    if (!obj || typeof obj !== "object") return obj;
    if (obj.emoji && typeof obj.emoji === "object" && obj.emoji.id) {
      const next = { ...obj };
      delete next.emoji;
      return next;
    }
    return obj;
  };

  const stripEmojiFromOptions = (opts) => {
    const list = Array.isArray(opts) ? opts : [];
    return list.map(o => stripEmoji(o));
  };

  const sanitizeComponentObject = (c) => {
    if (!c || typeof c !== "object") return c;
    const next = { ...c };
    if (next.options) next.options = stripEmojiFromOptions(next.options);
    if (next.components) next.components = next.components.map(sanitizeComponentObject);
    if (next.accessory) next.accessory = stripEmoji(next.accessory);
    return stripEmoji(next);
  };

  const flattenTextComponents = (list) => {
    const parts = [];
    for (const c of (Array.isArray(list) ? list : [])) {
      if (c?.type === 10 && typeof c.content === "string") parts.push(c.content);
    }
    const txt = parts.join("\n").trim();
    return v2Text(txt || "\u200b");
  };

  const sanitizeInner = (list) => {
    const out = [];
    for (const c of (Array.isArray(list) ? list : [])) {
      if (!c || typeof c !== "object") continue;

      if (c.type === 12) {
        const items = Array.isArray(c.items) ? c.items : [];
        const ok = items.some(it => isWellFormedUrl(it?.media?.url));
        if (!ok) continue;
        const filtered = items.filter(it => isWellFormedUrl(it?.media?.url)).map(it => {
          const next = { ...it, media: { url: String(it.media.url).trim() } };
          if (next.emoji) delete next.emoji;
          return next;
        });
        out.push({ type: 12, items: filtered });
        continue;
      }

      if (c.type === 9) {
        const acc = c.accessory;
        if (!acc) {
          out.push(flattenTextComponents(c.components));
          continue;
        }
        if (acc.type === 11 && !isWellFormedUrl(acc?.media?.url)) {
          out.push(flattenTextComponents(c.components));
          continue;
        }
        const nextAcc = stripEmoji(acc);
        const next = {
          ...c,
          accessory: nextAcc,
          components: sanitizeInner(c.components)
        };
        out.push(next);
        continue;
      }

      out.push(sanitizeComponentObject(c));
    }
    return out;
  };

  const top = Array.isArray(components) ? components : [];
  return top.map(c => {
    if (!c || typeof c !== "object") return c;
    if (c.type === 17) {
      return { ...c, components: sanitizeInner(c.components) };
    }
    return sanitizeComponentObject(c);
  });
}

function v2Text(content) {
  return { type: 10, content: String(content || "") };
}

function v2Divider() {
  return { type: 14, divider: true, spacing: 1 };
}

function v2RowWithButton({ content, customId, label, style = 2, emoji = null, disabled = false }) {
  const button = {
    type: 2,
    style,
    label: String(label || "Abrir"),
    custom_id: String(customId || ""),
    disabled: !!disabled
  };
  const em = parseEmojiToComponent(emoji);
  if (em) button.emoji = em;

  return {
    type: 9,
    accessory: button,
    components: [v2Text(content)]
  };
}

function v2ActionRowWithButton({ customId, label, style = 2, emoji = null, disabled = false }) {
  const button = {
    type: 2,
    style,
    label: String(label || "Abrir"),
    custom_id: String(customId || ""),
    disabled: !!disabled
  };
  const em = parseEmojiToComponent(emoji);
  if (em) button.emoji = em;

  return {
    type: 1,
    components: [button]
  };
}

function v2ActionRowWithStringSelect({ customId, placeholder, options, minValues = 1, maxValues = 1, disabled = false }) {
  const opts = (Array.isArray(options) ? options : []).slice(0, 25).map(o => {
    const out = {
      label: String(o?.label || "Opção").slice(0, 100),
      value: String(o?.value || "").slice(0, 100)
    };
    if (o?.description) out.description = String(o.description).slice(0, 100);
    const em = parseEmojiToComponent(o?.emoji);
    if (em) out.emoji = em;
    return out;
  }).filter(o => o.value.length);

  return {
    type: 1,
    components: [
      {
        type: 3,
        custom_id: String(customId || ""),
        placeholder: String(placeholder || "Selecione...").slice(0, 150),
        min_values: Math.max(0, Math.min(25, Number(minValues) || 1)),
        max_values: Math.max(1, Math.min(25, Number(maxValues) || 1)),
        disabled: !!disabled,
        options: opts
      }
    ]
  };
}

function v2SectionWithThumbnail({ contents, thumbnailUrl, thumbnailDescription = null, thumbnailSpoiler = false }) {
  const url = String(thumbnailUrl || "").trim();
  if (!isWellFormedUrl(url)) {
    const txt = (Array.isArray(contents) ? contents : [])
      .filter(v => v !== null && v !== undefined && String(v).length)
      .slice(0, 3)
      .map(v => String(v))
      .join("\n");
    return v2Text(txt || "\u200b");
  }
  const texts = (Array.isArray(contents) ? contents : [])
    .filter(v => v !== null && v !== undefined && String(v).length)
    .slice(0, 3)
    .map(v => v2Text(v));

  const section = {
    type: 9,
    components: texts.length ? texts : [v2Text("\u200b")]
  };

  const accessory = {
    type: 11,
    media: { url }
  };
  if (thumbnailDescription) accessory.description = String(thumbnailDescription);
  if (thumbnailSpoiler) accessory.spoiler = true;
  section.accessory = accessory;

  return {
    ...section
  };
}

function v2MediaBelow({ url, description = null, spoiler = false }) {
  const u = String(url || "").trim();
  if (!isWellFormedUrl(u)) return null;
  const item = { media: { url: u } };
  if (description) item.description = String(description);
  if (spoiler) item.spoiler = true;
  return { type: 12, items: [item] };
}

function v2MessageFlags({ ephemeral = false } = {}) {
  const IS_COMPONENTS_V2 = 1 << 15;
  const EPHEMERAL = 1 << 6;
  return ephemeral ? (IS_COMPONENTS_V2 | EPHEMERAL) : IS_COMPONENTS_V2;
}

async function respondInteractionV2(interaction, { components, content = null, ephemeral = false, mode = "auto" } = {}) {
  const data = {
    flags: v2MessageFlags({ ephemeral }),
    content: null,
    embeds: null,
    attachments: null,
    poll: null,
    stickers: null,
    components: Array.isArray(components) ? components : []
  };

  const isComponent = typeof interaction?.isMessageComponent === "function" && interaction.isMessageComponent();
  const wantsUpdate = mode === "update" || (mode === "auto" && isComponent);
  const isUnknownInteraction = (e) => {
    if (!e) return false;
    if (e?.code === 10062) return true;
    if (e?.rawError?.code === 10062) return true;
    const msg = String(e?.message || "");
    return msg.includes("Unknown interaction");
  };
  const isAlreadyAcknowledged = (e) => {
    if (!e) return false;
    if (e?.code === 40060) return true;
    if (e?.rawError?.code === 40060) return true;
    const msg = String(e?.message || "");
    return msg.includes("Interaction has already been acknowledged");
  };

  if (wantsUpdate && !interaction.deferred && !interaction.replied) {
    try {
      await interaction.client.rest.post(Routes.interactionCallback(interaction.id, interaction.token), {
        body: { type: 7, data },
        auth: false
      });
      return true;
    } catch (e) {
      if ((e?.code === 50035 || e?.rawError?.code === 50035) && Array.isArray(data.components)) {
        data.components = sanitizeV2Components(data.components);
        try {
          await interaction.client.rest.post(Routes.interactionCallback(interaction.id, interaction.token), {
            body: { type: 7, data },
            auth: false
          });
          return true;
        } catch (e2) {
          if (isUnknownInteraction(e2)) return false;
          if (!isAlreadyAcknowledged(e2)) throw e2;
        }
      }
      if (isUnknownInteraction(e)) return false;
      if (!isAlreadyAcknowledged(e)) throw e;
    }
  }

  if (!interaction.deferred && !interaction.replied) {
    try {
      await interaction.client.rest.post(Routes.interactionCallback(interaction.id, interaction.token), {
        body: { type: 4, data },
        auth: false
      });
      return true;
    } catch (e) {
      if ((e?.code === 50035 || e?.rawError?.code === 50035) && Array.isArray(data.components)) {
        data.components = sanitizeV2Components(data.components);
        try {
          await interaction.client.rest.post(Routes.interactionCallback(interaction.id, interaction.token), {
            body: { type: 4, data },
            auth: false
          });
          return true;
        } catch (e2) {
          if (isUnknownInteraction(e2)) return false;
          if (!isAlreadyAcknowledged(e2)) throw e2;
        }
      }
      if (isUnknownInteraction(e)) return false;
      if (!isAlreadyAcknowledged(e)) throw e;
    }
  }

  try {
    await interaction.client.rest.patch(Routes.webhookMessage(interaction.applicationId, interaction.token, "@original"), {
      body: data,
      auth: false
    });
    return true;
  } catch (e) {
    if ((e?.code === 50035 || e?.rawError?.code === 50035) && Array.isArray(data.components)) {
      data.components = sanitizeV2Components(data.components);
      try {
        await interaction.client.rest.patch(Routes.webhookMessage(interaction.applicationId, interaction.token, "@original"), {
          body: data,
          auth: false
        });
        return true;
      } catch (e2) {
        if (isUnknownInteraction(e2)) return false;
        throw e2;
      }
    }
    if (isUnknownInteraction(e)) return false;
    throw e;
  }
}

async function sendDMV2(client, user, { components, content = null } = {}) {
  ensureRestToken(client);
  const u = user?.createDM ? user : await client.users.fetch(user).catch(() => null);
  if (!u) return null;
  const dm = await u.createDM().catch(() => null);
  if (!dm) return null;
  return client.rest.post(Routes.channelMessages(dm.id), {
    body: { flags: 32768, content: content ?? null, embeds: null, poll: null, stickers: null, components: Array.isArray(components) ? components : [] }
  });
}

function v2Card({
  title = null,
  description = null,
  fields = [],
  accentColor = null,
  thumbnailUrl = null,
  bannerUrl = null,
  bannerPosition = "below",
  defaultThumbnailUrl = null,
  bodyDivider = true,
  titleDivider = false
} = {}) {
  const accent = typeof accentColor === "number" ? accentColor : (parseAccentColorInt(accentColor) ?? 0);
  const hasTitle = !!(title && String(title).trim().length);
  const thumbFinal = (thumbnailUrl && String(thumbnailUrl).trim().length)
    ? String(thumbnailUrl).trim()
    : (defaultThumbnailUrl && String(defaultThumbnailUrl).trim().length)
      ? String(defaultThumbnailUrl).trim()
      : null;
  const hasThumb = !!thumbFinal;
  const hasBanner = !!(bannerUrl && String(bannerUrl).trim().length);

  const hasDesc = !!(description && String(description).trim().length);
  const headerComponents = hasThumb
    ? (
        titleDivider && hasTitle && hasDesc
          ? [
              v2SectionWithThumbnail({
                contents: [`# ${title}`],
                thumbnailUrl: thumbFinal
              }),
              v2Divider(),
              v2Text(String(description))
            ]
          : [
              v2SectionWithThumbnail({
                contents: [hasTitle ? `# ${title}` : null, hasDesc ? String(description) : null],
                thumbnailUrl: thumbFinal
              })
            ]
      )
    : [
        ...(hasTitle ? [v2Text(`# ${title}`), v2Divider()] : []),
        ...(hasDesc ? [v2Text(String(description))] : [])
      ];

  const body = [];
  for (const f of (Array.isArray(fields) ? fields : [])) {
    const name = String(f?.name || "").trim();
    const value = String(f?.value || "").trim();
    if (!name && !value) continue;
    if (body.length) body.push(v2Divider());
    if (name) body.push(v2Text(`**${name}**`));
    if (value) body.push(v2Text(value));
  }

  const components = [...headerComponents];
  if (hasBanner && bannerPosition === "above") {
    if (components.length) components.push(v2Divider());
    const m = v2MediaBelow({ url: bannerUrl });
    if (m) components.push(m);
  }
  if (body.length) {
    if (components.length && bodyDivider) components.push(v2Divider());
    components.push(...body);
  }
  if (hasBanner && bannerPosition !== "above") {
    if (components.length) components.push(v2Divider());
    const m = v2MediaBelow({ url: bannerUrl });
    if (m) components.push(m);
  }

  return [{ type: 17, accent_color: accent, components: components.length ? components : [v2Text("\u200b")] }];
}

function chunk(arr, size) {
  const out = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}

function ensureRestToken(client) {
  try {
    if (!client?.rest?.setToken) return;
    const hasToken = !!client?.rest?.token;
    if (hasToken) return;
    const t = client?.token || require("../config.json")?.token || process.env.TOKEN || process.env.DISCORD_TOKEN || null;
    if (t) client.rest.setToken(t);
  } catch {}
}

async function sendV2Message(client, channelId, components) {
  ensureRestToken(client);
  return client.rest.post(Routes.channelMessages(channelId), {
    body: { flags: 32768, content: null, embeds: null, poll: null, stickers: null, components }
  });
}

async function editV2Message(client, channelId, messageId, components) {
  ensureRestToken(client);
  return client.rest.patch(Routes.channelMessage(channelId, messageId), {
    body: { flags: 32768, content: null, embeds: null, poll: null, stickers: null, components }
  });
}

async function upsertV2MultiMessage(client, channel, oldMessageIds, pages) {
  const channelId = channel.id;
  const oldIds = Array.isArray(oldMessageIds) ? oldMessageIds : [];
  const existsAll = await Promise.all(oldIds.map(mid => channel.messages.fetch(mid).then(() => true).catch(() => false)));
  const needsRepost = oldIds.length !== pages.length || existsAll.some(v => !v);

  if (needsRepost) {
    for (const mid of oldIds) {
      const msg = await channel.messages.fetch(mid).catch(() => null);
      if (msg && msg.deletable) await msg.delete().catch(() => null);
    }
    const newIds = [];
    for (const page of pages) {
      const res = await sendV2Message(client, channelId, page);
      if (!res?.id) throw new Error("Falha ao enviar mensagem (V2).");
      newIds.push(res.id);
    }
    return newIds;
  }

  for (let i = 0; i < pages.length; i++) {
    await editV2Message(client, channelId, oldIds[i], pages[i]).catch(() => null);
  }
  return oldIds;
}

function buildTicketPanelV2({ titulo, descricao, cor, funcoes, buttonStyle, buttonEmoji, prefixCustomId, thumbnailUrl = null, thumbnailDescription = null, thumbnailSpoiler = false, bannerUrl = null, bannerDescription = null, bannerSpoiler = false, bannerPosition = "above" }) {
  const accent = parseAccentColorInt(cor) ?? 0;
  const hasThumb = !!(thumbnailUrl && String(thumbnailUrl).trim().length);
  const hasBanner = !!(bannerUrl && String(bannerUrl).trim().length);
  const list = Array.isArray(funcoes) ? funcoes : [];

  const headerComponents = hasThumb
    ? [
        v2SectionWithThumbnail({
          contents: [`# ${titulo}`, String(descricao || "")],
          thumbnailUrl,
          thumbnailDescription,
          thumbnailSpoiler
        })
      ]
    : [v2Text(`# ${titulo}`), v2Divider(), v2Text(descricao)];

  const perPage = 10;
  const pages = [];
  const groups = chunk(list, perPage);
  for (const group of (groups.length ? groups : [[]])) {
    const components = [...headerComponents];

    if (hasBanner && bannerPosition === "above") {
      const m = v2MediaBelow({ url: bannerUrl, description: bannerDescription, spoiler: bannerSpoiler });
      if (m) components.push(v2Divider(), m);
    }

    components.push(v2Divider());

    for (let i = 0; i < group.length; i++) {
      const f = group[i];
      const nome = String(f?.nome || "Opção");
      const pre = String(f?.preDescricao || "Clique para abrir");
      const emoji = f?.emoji || buttonEmoji || null;
      components.push(
        v2Text(`**${nome}**\n${pre}`),
        v2ActionRowWithButton({
          customId: `${prefixCustomId}${nome}`,
          label: nome.slice(0, 80),
          style: buttonStyle || 2,
          emoji
        })
      );
      if (i !== group.length - 1) components.push(v2Divider());
    }

    if (hasBanner && bannerPosition !== "above") {
      const m = v2MediaBelow({ url: bannerUrl, description: bannerDescription, spoiler: bannerSpoiler });
      if (m) components.push(v2Divider(), m);
    }

    components.push(v2Divider(), v2Text(`*Atualizado em: <t:${Math.floor(Date.now() / 1000)}:f>*`));

    pages.push([
      {
        type: 17,
        accent_color: accent,
        components
      }
    ]);
  }

  return pages;
}

function buildTicketSelectPanelV2({ titulo = null, descricao, cor, selectCustomId, placeholder, options, thumbnailUrl = null, thumbnailDescription = null, thumbnailSpoiler = false, bannerUrl = null, bannerDescription = null, bannerSpoiler = false, bannerPosition = "below", disabled = false }) {
  const accent = parseAccentColorInt(cor) ?? 0;
  const hasTitle = !!(titulo && String(titulo).trim().length);
  const hasThumb = !!(thumbnailUrl && String(thumbnailUrl).trim().length);
  const hasBanner = !!(bannerUrl && String(bannerUrl).trim().length);

  const headerComponents = hasThumb
    ? [
        v2SectionWithThumbnail({
          contents: [hasTitle ? `# ${titulo}` : null, String(descricao || "")],
          thumbnailUrl,
          thumbnailDescription,
          thumbnailSpoiler
        })
      ]
    : (hasTitle
        ? [v2Text(`# ${titulo}`), v2Divider(), v2Text(descricao || "")]
        : [v2Text(descricao || "")]);

  const containers = [
    {
      type: 17,
      accent_color: accent,
      components: [
        ...headerComponents,
        ...(hasBanner && bannerPosition === "above" ? [v2Divider(), v2MediaBelow({ url: bannerUrl, description: bannerDescription, spoiler: bannerSpoiler })] : []),
        v2Divider(),
        v2ActionRowWithStringSelect({
          customId: selectCustomId,
          placeholder,
          options,
          minValues: 1,
          maxValues: 1,
          disabled
        }),
        ...(hasBanner && bannerPosition !== "above" ? [v2Divider(), v2MediaBelow({ url: bannerUrl, description: bannerDescription, spoiler: bannerSpoiler })] : [])
      ]
    }
  ];

  return chunk(containers, 10);
}

function buildSingleButtonPanelV2({ titulo, descricao, cor, buttonCustomId, buttonLabel, buttonEmoji, buttonStyle, disabled = false, thumbnailUrl = null, thumbnailDescription = null, thumbnailSpoiler = false, bannerUrl = null, bannerDescription = null, bannerSpoiler = false, bannerPosition = "below", ctaPosition = "above_banner" }) {
  const accent = parseAccentColorInt(cor) ?? 0;
  const hasThumb = !!(thumbnailUrl && String(thumbnailUrl).trim().length);
  const hasBanner = !!(bannerUrl && String(bannerUrl).trim().length);
  const headerComponents = hasThumb
    ? [
        v2SectionWithThumbnail({
          contents: [`# ${titulo}`, String(descricao || "")],
          thumbnailUrl,
          thumbnailDescription,
          thumbnailSpoiler
        })
      ]
    : [v2Text(`# ${titulo}`), v2Divider(), v2Text(descricao)];
  const ctaBlock = [
    v2Text(`Clique no botão para continuar.`),
    v2ActionRowWithButton({
      customId: buttonCustomId,
      label: buttonLabel,
      style: buttonStyle || 2,
      emoji: buttonEmoji || null,
      disabled
    })
  ];

  const components = [...headerComponents];
  if (hasBanner && bannerPosition === "above") {
    components.push(v2Divider(), v2MediaBelow({ url: bannerUrl, description: bannerDescription, spoiler: bannerSpoiler }));
  }

  components.push(v2Divider());

  const shouldBannerBeBelow = hasBanner && bannerPosition !== "above";
  const shouldCtaBeBelowBanner = String(ctaPosition || "").toLowerCase() === "below_banner";

  if (shouldBannerBeBelow && shouldCtaBeBelowBanner) {
    components.push(
      v2MediaBelow({ url: bannerUrl, description: bannerDescription, spoiler: bannerSpoiler }),
      v2Divider(),
      ...ctaBlock
    );
  } else {
    components.push(...ctaBlock);
    if (shouldBannerBeBelow) {
      components.push(v2Divider(), v2MediaBelow({ url: bannerUrl, description: bannerDescription, spoiler: bannerSpoiler }));
    }
  }

  const containers = [{ type: 17, accent_color: accent, components }];
  return chunk(containers, 10);
}

function buildStatsPanelV2({ guildName, titulo, cor, blocks }) {
  const accent = parseAccentColorInt(cor) ?? 0;
  const now = Math.floor(Date.now() / 1000);
  const containers = [
    {
      type: 17,
      accent_color: accent,
      components: [v2Text(`# ${titulo}`), v2Divider(), v2Text(`*Servidor:* **${guildName}**\n*Atualizado em:* <t:${now}:f>`)]
    }
  ];

  for (const b of (Array.isArray(blocks) ? blocks : [])) {
    containers.push({
      type: 17,
      accent_color: null,
      components: [
        v2Text(`## ${b.title}`),
        v2Divider(),
        v2Text(`> 🕓 **24h:** \`${b.h24}\`\n> 📅 **7d:** \`${b.d7}\`\n> 🗓️ **30d:** \`${b.d30}\`\n> 📊 **Total:** \`${b.total}\``)
      ]
    });
  }

  return chunk(containers, 10);
}

function buildNotifyConfigPanelV2({ guildName, cor, config }) {
  const accent = parseAccentColorInt(cor) ?? 0;
  const c = config || {};
  const tipo = String(c.tipo || "embed").toUpperCase();
  const now = Math.floor(Date.now() / 1000);

  const containers = [
    {
      type: 17,
      accent_color: accent,
      components: [
        v2Text(`# Sistema de Notificação`),
        v2Divider(),
        v2Text(`*Servidor:* **${guildName}**\n*Tipo:* \`${tipo}\`\n*Atualizado:* <t:${now}:R>`)
      ]
    },
    {
      type: 17,
      accent_color: null,
      components: [
        v2Text(`## Prévia`),
        v2Divider(),
        v2Text(`**Título:** \`${c.titulo || "-"}\`\n**Descrição:** ${c.descricao || "-"}`),
        v2Divider(),
        v2Text(`**Banner:** ${c.banner ? `<${c.banner}>` : "`Não definido`"}\n**Miniatura:** ${c.miniatura ? `<${c.miniatura}>` : "`Não definido`"}`),
        v2Divider(),
        v2Text(`**Botão:** \`${c.cta_label || "JOGUE AGORA"}\`\n**Link:** ${c.cta_url ? `<${c.cta_url}>` : "`Não definido`"}`)
      ]
    },
    {
      type: 17,
      accent_color: null,
      components: [
        v2Text(`## Ações`),
        v2Divider(),
        v2RowWithButton({ content: "Editar o título da notificação.", customId: "notify_edit_title", label: "Editar Título", style: 2, emoji: "<:edit:1470268420305190924>" }),
        v2RowWithButton({ content: "Editar a descrição da notificação.", customId: "notify_edit_desc", label: "Editar Descrição", style: 2, emoji: "<:renomearTicket:1391510356597149716>" }),
        v2RowWithButton({ content: "Definir URL do banner (imagem).", customId: "notify_edit_banner", label: "Editar Banner", style: 2, emoji: "<:imgedit:1492064504899571803>" }),
        v2RowWithButton({ content: "Definir URL da miniatura (imagem).", customId: "notify_edit_mini", label: "Editar Miniatura", style: 2, emoji: "<:imgedit:1492064504899571803>" }),
        v2RowWithButton({ content: "Alterar o link do botão (CTA).", customId: "notify_edit_cta_url", label: "Editar Link", style: 2, emoji: "🔗" }),
        v2Divider(),
        v2RowWithButton({ content: "Alternar entre Embed e Texto.", customId: "notify_toggle_type", label: "Trocar Tipo", style: 2, emoji: "<:atthierarquia:1492065126508134451>" }),
        v2RowWithButton({ content: "Aplicar a mensagem padrão (The Angels).", customId: "notify_use_default", label: "Mensagem Padrão", style: 2, emoji: "<:robo2:1424614987644801045>" }),
        v2RowWithButton({ content: "Selecionar cargos alvo e enviar no PV.", customId: "notify_next_roles", label: "Selecionar Cargos", style: 3, emoji: "➡️" })
      ]
    }
  ];

  return chunk(containers, 10);
}

function buildNotifyReportV2({ guildName, cor, total, success, failure }) {
  const accent = parseAccentColorInt(cor) ?? 0;
  const now = Math.floor(Date.now() / 1000);
  const containers = [
    {
      type: 17,
      accent_color: accent,
      components: [
        v2Text(`# Relatório de Envio`),
        v2Divider(),
        v2Text(`*Servidor:* **${guildName}**\n*Finalizado:* <t:${now}:f>`)
      ]
    },
    {
      type: 17,
      accent_color: null,
      components: [
        v2Text(`## Resultado`),
        v2Divider(),
        v2Text(`> 📊 **Total:** \`${total}\`\n> <:certob:1492079602338762853> **Sucesso:** \`${success}\`\n> ❌ **Falha:** \`${failure}\``)
      ]
    }
  ];
  return chunk(containers, 10);
}

function buildSimpleMenuV2({ titulo, descricao, cor, items }) {
  const accent = parseAccentColorInt(cor) ?? 0;
  const containers = [
    {
      type: 17,
      accent_color: accent,
      components: [v2Text(`# ${titulo}`), v2Divider(), v2Text(descricao || "")]
    }
  ];
  for (const it of (Array.isArray(items) ? items : [])) {
    const label = String(it?.label || "Ação");
    const desc = String(it?.desc || "");
    const id = String(it?.customId || "");
    const style = it?.style || 2;
    const emoji = it?.emoji || null;
    containers.push({
      type: 17,
      accent_color: null,
      components: [
        v2RowWithButton({
          content: `**${label}**\n${desc}`,
          customId: id,
          label,
          style,
          emoji
        })
      ]
    });
  }
  return chunk(containers, 10);
}

module.exports = {
  v2Text,
  v2Divider,
  v2RowWithButton,
  v2ActionRowWithButton,
  v2Card,
  v2MessageFlags,
  respondInteractionV2,
  sendDMV2,
  sendV2Message,
  buildTicketPanelV2,
  buildTicketSelectPanelV2,
  buildSingleButtonPanelV2,
  buildStatsPanelV2,
  buildNotifyConfigPanelV2,
  buildNotifyReportV2,
  buildSimpleMenuV2,
  upsertV2MultiMessage
};
