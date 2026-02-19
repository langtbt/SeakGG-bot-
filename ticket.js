const { SlashCommandBuilder, PermissionFlagsBits } = require('discord.js');
const db = require('../utils/database');
const { buildTicketEmbed, buildStaffActionRow } = require('../utils/ticketUtils');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('ticket')
    .setDescription('Ticket management commands')
    .addSubcommand(sub => sub.setName('info').setDescription('Show info about the current ticket'))
    .addSubcommand(sub => sub.setName('notes').setDescription('View staff notes for this ticket'))
    .addSubcommand(sub => sub
      .setName('assign')
      .setDescription('Manually assign this ticket to a staff member')
      .addUserOption(opt => opt.setName('member').setDescription('Staff member to assign').setRequired(true))
    )
    .addSubcommand(sub => sub
      .setName('lookup')
      .setDescription('Look up a ticket by number')
      .addIntegerOption(opt => opt.setName('number').setDescription('Ticket number').setRequired(true))
    ),

  async execute(interaction) {
    const sub = interaction.options.getSubcommand();
    const isStaff = interaction.member?.roles?.cache?.has(process.env.SUPPORT_TEAM_ROLE_ID);
    const isAdmin = interaction.member?.roles?.cache?.has(process.env.ADMIN_ROLE_ID);

    if (sub === 'info') {
      const ticket = db.getTicketByChannel(interaction.channelId);
      if (!ticket) return interaction.reply({ content: '❌ This is not a ticket channel.', ephemeral: true });

      const embed = buildTicketEmbed(ticket);
      const row = buildStaffActionRow(ticket, ticket.status === 'closed');
      await interaction.reply({ embeds: [embed], components: [row] });
      return;
    }

    if (sub === 'notes') {
      if (!isStaff && !isAdmin) return interaction.reply({ content: '❌ Staff only.', ephemeral: true });
      const ticket = db.getTicketByChannel(interaction.channelId);
      if (!ticket) return interaction.reply({ content: '❌ Not a ticket channel.', ephemeral: true });

      const notes = db.getNotes(ticket.id);
      if (notes.length === 0) return interaction.reply({ content: '📝 No notes for this ticket.', ephemeral: true });

      const { EmbedBuilder } = require('discord.js');
      const embed = new EmbedBuilder()
        .setColor(0x5865F2)
        .setTitle(`📝 Notes — Ticket #${ticket.ticket_number}`)
        .setDescription(notes.map(n =>
          `**${n.staff_username}** — <t:${Math.floor(n.created_at / 1000)}:R>\n${n.note}`
        ).join('\n\n─────────────────\n\n'));

      await interaction.reply({ embeds: [embed], ephemeral: true });
      return;
    }

    if (sub === 'assign') {
      if (!isAdmin) return interaction.reply({ content: '❌ Admin only.', ephemeral: true });
      const ticket = db.getTicketByChannel(interaction.channelId);
      if (!ticket) return interaction.reply({ content: '❌ Not a ticket channel.', ephemeral: true });

      const target = interaction.options.getMember('member');
      db.updateTicketAssignment(interaction.channelId, target.id, target.user.username);
      db.updateStaffAssigned(target.id, target.user.username);

      await interaction.channel.permissionOverwrites.edit(target.id, { ViewChannel: true, SendMessages: true, ReadMessageHistory: true, ManageMessages: true });

      const { EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle } = require('discord.js');
      const { buildAssignmentDMEmbed, sendStaffDM } = require('../utils/ticketUtils');

      const updatedTicket = db.getTicketByChannel(interaction.channelId);
      const dmEmbed = buildAssignmentDMEmbed(updatedTicket, interaction.guild.name);
      const viewBtn = new ActionRowBuilder().addComponents(
        new ButtonBuilder().setLabel('View Ticket').setStyle(ButtonStyle.Link).setURL(`https://discord.com/channels/${interaction.guild.id}/${interaction.channelId}`)
      );
      await sendStaffDM(target, dmEmbed, [viewBtn]);

      const assignEmbed = new EmbedBuilder()
        .setColor(0x57F287)
        .setDescription(`✅ Ticket assigned to <@${target.id}> by <@${interaction.user.id}>.`)
        .setTimestamp();

      await interaction.reply({ embeds: [assignEmbed] });
      return;
    }

    if (sub === 'lookup') {
      if (!isStaff && !isAdmin) return interaction.reply({ content: '❌ Staff only.', ephemeral: true });
      const num = interaction.options.getInteger('number');
      const ticket = db.getTicketByNumber(num);
      if (!ticket) return interaction.reply({ content: `❌ Ticket #${num} not found.`, ephemeral: true });

      const embed = buildTicketEmbed(ticket);
      const channelLink = interaction.guild.channels.cache.get(ticket.channel_id);
      if (channelLink) embed.addFields({ name: '📌 Channel', value: `${channelLink}` });
      await interaction.reply({ embeds: [embed], ephemeral: true });
      return;
    }
  }
};
