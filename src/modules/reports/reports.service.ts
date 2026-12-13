import { Injectable, ForbiddenException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { Lead } from '../leads/entities/lead.entity';
import { Client } from '../clients/entities/client.entity';
import { LeadFollowup } from '../followups/entities/lead-followup.entity';
import { LeadCallHistory } from '../leads/entities/lead-call-history.entity';
import { LeadAssignmentHistory } from '../leads/entities/lead-assignment-history.entity';
import { LeadActivityHistory } from '../leads/entities/lead-activity-history.entity';
import { User } from '../users/entities/user.entity';
import { BusinessCategory } from '../categories/entities/business-category.entity';
import { CommercialCategory } from '../commercial-categories/entities/commercial-category.entity';
import { CommercialNiche } from '../commercial-categories/entities/commercial-niche.entity';
import { LeadStatus, FollowupStatus, ClientStatus, RoleCode } from '../../common/enums';
import { QueryTeamPerformanceDto } from './dto/query-team-performance.dto';

@Injectable()
export class ReportsService {
  constructor(private readonly dataSource: DataSource) {}

  async getSidebarCounts(tenantId: string, userId?: string, roles: string[] = []) {
    const leadRepo = this.dataSource.getRepository(Lead);
    const clientRepo = this.dataSource.getRepository(Client);
    const followupRepo = this.dataSource.getRepository(LeadFollowup);

    const isUserOnly =
      roles.length > 0 &&
      !roles.includes('SUPER_ADMIN') &&
      !roles.includes('ADMIN') &&
      !roles.includes('TENANT_ADMIN');

    // 1. All Leads
    const allLeadsQb = leadRepo
      .createQueryBuilder('lead')
      .where('lead.tenant_id = :tenantId', { tenantId });

    if (isUserOnly && userId) {
      allLeadsQb.andWhere(
        '(lead.assigned_to = :userId OR lead.created_by = :userId OR lead.assigned_to IS NULL)',
        { userId },
      );
    }
    const allLeads = await allLeadsQb.getCount();

    // 2. New Leads
    const newLeadsQb = leadRepo
      .createQueryBuilder('lead')
      .where('lead.tenant_id = :tenantId AND lead.status = :status', {
        tenantId,
        status: LeadStatus.NEW,
      });

    if (isUserOnly && userId) {
      newLeadsQb.andWhere(
        '(lead.assigned_to = :userId OR lead.created_by = :userId OR lead.assigned_to IS NULL)',
        { userId },
      );
    }
    const newLeads = await newLeadsQb.getCount();

    // 3. Follow-ups (Pending, categorized by Asia/Kolkata calendar date)
    const followupsQb = followupRepo
      .createQueryBuilder('f')
      .where('f.tenant_id = :tenantId AND f.status = :status', {
        tenantId,
        status: FollowupStatus.PENDING,
      });

    if (isUserOnly && userId) {
      followupsQb.andWhere('f.assigned_to = :userId', { userId });
    }
    const pendingFollowups = await followupsQb.getMany();

    const kolkataDateStr = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Kolkata',
    }).format(new Date());

    let todayFollowups = 0;
    let upcomingFollowups = 0;
    let overdueFollowups = 0;

    for (const f of pendingFollowups) {
      const fDateStr = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Kolkata',
      }).format(new Date(f.scheduled_at));
      if (fDateStr === kolkataDateStr) {
        todayFollowups++;
      } else if (fDateStr > kolkataDateStr) {
        upcomingFollowups++;
      } else {
        overdueFollowups++;
      }
    }

    // 4. Open Clients
    const clientQb = clientRepo
      .createQueryBuilder('c')
      .where('c.tenant_id = :tenantId AND c.status = :status', {
        tenantId,
        status: ClientStatus.OPEN,
      });

    if (isUserOnly && userId) {
      clientQb.andWhere('c.assigned_to = :userId', { userId });
    }
    const openClients = await clientQb.getCount();

    return {
      allLeads,
      newLeads,
      todayFollowups,
      totalFollowups: pendingFollowups.length,
      upcomingFollowups,
      overdueFollowups,
      openClients,
    };
  }

  async getDashboardData(tenantId: string) {
    const leadRepo = this.dataSource.getRepository(Lead);
    const clientRepo = this.dataSource.getRepository(Client);
    const followupRepo = this.dataSource.getRepository(LeadFollowup);

    // 1. Metrics / Totals
    const totalLeads = await leadRepo.count({ where: { tenant_id: tenantId } });
    const newLeads = await leadRepo.count({
      where: { tenant_id: tenantId, status: LeadStatus.NEW },
    });
    const interestedLeads = await leadRepo.count({
      where: { tenant_id: tenantId, status: LeadStatus.INTERESTED },
    });
    const pendingFollowups = await followupRepo.count({
      where: { tenant_id: tenantId, status: FollowupStatus.PENDING },
    });
    const totalClients = await clientRepo.count({ where: { tenant_id: tenantId } });
    const activeClients = await clientRepo.count({
      where: { tenant_id: tenantId, status: ClientStatus.OPEN },
    });
    const completedClients = await clientRepo.count({
      where: { tenant_id: tenantId, status: ClientStatus.COMPLETED },
    });

    // 2. Status breakdown for Lead Overview (Stage distribution)
    const statusCountsRaw = await leadRepo
      .createQueryBuilder('lead')
      .select('lead.status', 'status')
      .addSelect('COUNT(lead.id)', 'count')
      .where('lead.tenant_id = :tenantId', { tenantId })
      .groupBy('lead.status')
      .getRawMany();

    const statusCounts: Record<string, number> = {};
    for (const row of statusCountsRaw) {
      statusCounts[row.status] = parseInt(row.count, 10);
    }

    // 3. Today's follow-ups (in Asia/Kolkata calendar date)
    const kolkataDateStr = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Kolkata',
    }).format(new Date());

    const allPending = await followupRepo
      .createQueryBuilder('f')
      .leftJoinAndSelect('f.lead', 'lead')
      .leftJoinAndSelect('lead.business', 'business')
      .leftJoinAndSelect('f.assignee', 'assignee')
      .where('f.tenant_id = :tenantId AND f.status = :status', {
        tenantId,
        status: FollowupStatus.PENDING,
      })
      .orderBy('f.scheduled_at', 'ASC')
      .getMany();

    const todaysFollowups = allPending
      .filter((f) => {
        const fDateStr = new Intl.DateTimeFormat('en-CA', {
          timeZone: 'Asia/Kolkata',
        }).format(new Date(f.scheduled_at));
        return fDateStr === kolkataDateStr;
      })
      .slice(0, 10);

    // 4. Recent leads
    const recentLeads = await leadRepo
      .createQueryBuilder('lead')
      .leftJoinAndSelect('lead.business', 'business')
      .leftJoinAndSelect('lead.assignee', 'assignee')
      .where('lead.tenant_id = :tenantId', { tenantId })
      .orderBy('lead.created_at', 'DESC')
      .take(6)
      .getMany();

    return {
      metrics: {
        totalLeads,
        newLeads,
        interestedLeads,
        pendingFollowups,
        totalClients,
        activeClients,
        completedClients,
      },
      statusCounts,
      todaysFollowups,
      recentLeads,
    };
  }

  async getTelemetryData(tenantId: string) {
    const leadRepo = this.dataSource.getRepository(Lead);
    const clientRepo = this.dataSource.getRepository(Client);
    const userRepo = this.dataSource.getRepository(User);
    const categoryRepo = this.dataSource.getRepository(BusinessCategory);
    const commCatRepo = this.dataSource.getRepository(CommercialCategory);
    const commNicheRepo = this.dataSource.getRepository(CommercialNiche);

    // 1. Overall counts
    const totalLeads = await leadRepo.count({ where: { tenant_id: tenantId } });
    const totalClients = await clientRepo.count({ where: { tenant_id: tenantId } });

    const totalCallsRaw = await leadRepo
      .createQueryBuilder('lead')
      .innerJoin('lead.call_history', 'call')
      .where('lead.tenant_id = :tenantId', { tenantId })
      .select('COUNT(call.id)', 'count')
      .getRawOne();
    const totalCalls = totalCallsRaw?.count ? parseInt(totalCallsRaw.count, 10) : 0;

    const conversionRate = totalLeads > 0 ? ((totalClients / totalLeads) * 100).toFixed(1) : '0.0';

    // 2. Status distribution
    const statusCountsRaw = await leadRepo
      .createQueryBuilder('lead')
      .select('lead.status', 'status')
      .addSelect('COUNT(lead.id)', 'count')
      .where('lead.tenant_id = :tenantId', { tenantId })
      .groupBy('lead.status')
      .getRawMany();

    const statusBreakdown = statusCountsRaw.map((row) => ({
      status: row.status,
      count: parseInt(row.count, 10),
      percent:
        totalLeads > 0
          ? ((parseInt(row.count, 10) / totalLeads) * 100).toFixed(1) + '%'
          : '0%',
    }));

    // 3. Pincode performance
    const pincodeRaw = await leadRepo
      .createQueryBuilder('lead')
      .leftJoin('lead.business', 'business')
      .select('business.pincode', 'pincode')
      .addSelect('COUNT(lead.id)', 'leadsFound')
      .where('lead.tenant_id = :tenantId AND business.pincode IS NOT NULL', { tenantId })
      .groupBy('business.pincode')
      .orderBy('COUNT(lead.id)', 'DESC')
      .limit(10)
      .getRawMany();

    const pincodePerformance = [];
    for (const p of pincodeRaw) {
      const clientsWon = await clientRepo
        .createQueryBuilder('client')
        .leftJoin('client.business', 'business')
        .where('client.tenant_id = :tenantId AND business.pincode = :pin', {
          tenantId,
          pin: p.pincode,
        })
        .getCount();

      const revenueRaw = await clientRepo
        .createQueryBuilder('client')
        .leftJoin('client.business', 'business')
        .select('SUM(client.final_amount)', 'revenue')
        .where('client.tenant_id = :tenantId AND business.pincode = :pin', {
          tenantId,
          pin: p.pincode,
        })
        .getRawOne();

      const revenueVal = revenueRaw?.revenue ? Number(revenueRaw.revenue) : 0;
      pincodePerformance.push({
        pincode: p.pincode,
        area: `PIN ${p.pincode}`,
        leadsFound: parseInt(p.leadsFound, 10),
        clientsWon,
        revenue: `₹${revenueVal.toLocaleString('en-IN')}`,
      });
    }

    // 4. Commercial Category & Niche performance
    const commercialCategories = await commCatRepo.find({ order: { name: 'ASC' } });
    const categoryPerformance = [];

    for (const cat of commercialCategories) {
      const leadsCount = await leadRepo
        .createQueryBuilder('lead')
        .where('lead.tenant_id = :tenantId AND lead.commercial_category_id = :catId', {
          tenantId,
          catId: cat.id,
        })
        .getCount();

      const clientsWon = await clientRepo
        .createQueryBuilder('client')
        .leftJoin('client.source_lead', 'source_lead')
        .where(
          'client.tenant_id = :tenantId AND (client.commercial_category_id = :catId OR source_lead.commercial_category_id = :catId)',
          { tenantId, catId: cat.id },
        )
        .getCount();

      const rate = leadsCount > 0 ? ((clientsWon / leadsCount) * 100).toFixed(1) + '%' : '0.0%';

      categoryPerformance.push({
        id: cat.id,
        category: cat.name,
        code: cat.code,
        status: cat.status,
        totalLeads: leadsCount,
        converted: clientsWon,
        conversionRate: rate,
      });
    }

    // Historical legacy business_categories fallback
    const legacyCategories = await categoryRepo.find({ where: { is_active: true } });
    for (const cat of legacyCategories) {
      const leadsCount = await leadRepo
        .createQueryBuilder('lead')
        .leftJoin('lead.business', 'business')
        .where(
          'lead.tenant_id = :tenantId AND lead.commercial_category_id IS NULL AND business.category_id = :catId',
          { tenantId, catId: cat.id },
        )
        .getCount();

      if (leadsCount > 0) {
        const clientsWon = await clientRepo
          .createQueryBuilder('client')
          .leftJoin('client.business', 'business')
          .leftJoin('client.source_lead', 'source_lead')
          .where(
            'client.tenant_id = :tenantId AND client.commercial_category_id IS NULL AND source_lead.commercial_category_id IS NULL AND business.category_id = :catId',
            { tenantId, catId: cat.id },
          )
          .getCount();

        const rate = ((clientsWon / leadsCount) * 100).toFixed(1) + '%';
        categoryPerformance.push({
          id: cat.id,
          category: `${cat.name} (Legacy)`,
          code: 'LEGACY',
          status: 'ACTIVE',
          totalLeads: leadsCount,
          converted: clientsWon,
          conversionRate: rate,
        });
      }
    }

    // Commercial Niches performance
    const commercialNiches = await commNicheRepo.find({
      relations: ['category'],
      order: { name: 'ASC' },
    });
    const nichePerformance = [];

    for (const niche of commercialNiches) {
      const leadsCount = await leadRepo
        .createQueryBuilder('lead')
        .where('lead.tenant_id = :tenantId AND lead.commercial_niche_id = :nicheId', {
          tenantId,
          nicheId: niche.id,
        })
        .getCount();

      const clientsWon = await clientRepo
        .createQueryBuilder('client')
        .leftJoin('client.source_lead', 'source_lead')
        .where(
          'client.tenant_id = :tenantId AND (client.commercial_niche_id = :nicheId OR source_lead.commercial_niche_id = :nicheId)',
          { tenantId, nicheId: niche.id },
        )
        .getCount();

      const rate = leadsCount > 0 ? ((clientsWon / leadsCount) * 100).toFixed(1) + '%' : '0.0%';

      nichePerformance.push({
        id: niche.id,
        niche: niche.name,
        code: niche.code,
        category: niche.category?.name || 'Unassigned',
        status: niche.status,
        totalLeads: leadsCount,
        converted: clientsWon,
        conversionRate: rate,
      });
    }

    // 5. User / Sales rep performance (strictly for this tenant)
    const users = await userRepo.find({
      where: { tenant_id: tenantId, is_active: true },
      relations: ['user_roles', 'user_roles.role'],
    });

    const salesUsers = [];
    for (const u of users) {
      const leadsHandled = await leadRepo.count({
        where: { tenant_id: tenantId, assigned_to: u.id },
      });
      const callsMadeRaw = await leadRepo
        .createQueryBuilder('lead')
        .innerJoin('lead.call_history', 'call')
        .where('lead.tenant_id = :tenantId AND call.called_by = :uid', {
          tenantId,
          uid: u.id,
        })
        .select('COUNT(call.id)', 'count')
        .getRawOne();
      const callsMade = callsMadeRaw?.count ? parseInt(callsMadeRaw.count, 10) : 0;

      const dealsClosed = await clientRepo.count({
        where: { tenant_id: tenantId, assigned_to: u.id, status: ClientStatus.COMPLETED },
      });
      const convRate = leadsHandled > 0 ? ((dealsClosed / leadsHandled) * 100).toFixed(1) + '%' : '0.0%';

      const userRevenueRaw = await clientRepo
        .createQueryBuilder('client')
        .select('SUM(client.final_amount)', 'revenue')
        .where('client.tenant_id = :tenantId AND client.assigned_to = :uid', {
          tenantId,
          uid: u.id,
        })
        .getRawOne();
      const userRev = userRevenueRaw?.revenue ? Number(userRevenueRaw.revenue) : 0;

      const roleName = u.user_roles?.[0]?.role?.name || 'Agent';

      salesUsers.push({
        id: u.id,
        name: `${u.first_name} ${u.last_name || ''}`.trim(),
        role: roleName,
        leadsHandled,
        callsMade,
        dealsClosed,
        conversionRate: convRate,
        revenueGenerated: `₹${userRev.toLocaleString('en-IN')}`,
      });
    }

    // 6. Lead Source breakdown
    const sourceCountsRaw = await leadRepo
      .createQueryBuilder('lead')
      .select('lead.source', 'source')
      .addSelect('COUNT(lead.id)', 'count')
      .where('lead.tenant_id = :tenantId', { tenantId })
      .groupBy('lead.source')
      .getRawMany();

    const sourceBreakdown = sourceCountsRaw.map((row) => ({
      source: row.source || 'LEAD_FINDER',
      count: parseInt(row.count, 10),
      percent:
        totalLeads > 0
          ? ((parseInt(row.count, 10) / totalLeads) * 100).toFixed(1) + '%'
          : '0%',
    }));

    return {
      kpis: {
        totalLeads,
        totalClients,
        totalCalls,
        conversionRate: `${conversionRate}%`,
      },
      statusBreakdown,
      sourceBreakdown,
      pincodePerformance,
      categoryPerformance,
      nichePerformance,
      salesUsers,
    };
  }

  async getTeamPerformance(
    tenantId: string,
    query: QueryTeamPerformanceDto,
    currentUser?: { id: string; roles?: string[]; permissions?: string[] },
  ) {
    const isSuperAdmin = currentUser?.roles?.includes(RoleCode.SUPER_ADMIN);
    const isTenantAdmin =
      currentUser?.roles?.includes(RoleCode.ADMIN) ||
      currentUser?.roles?.includes(RoleCode.TENANT_ADMIN);

    const userRepo = this.dataSource.getRepository(User);

    // If team member (non-admin), restrict strictly to own user record
    let targetMemberId = query.memberId;
    if (!isSuperAdmin && !isTenantAdmin) {
      targetMemberId = currentUser?.id;
    }

    // Fetch tenant users eligible for performance tracking
    const usersQb = userRepo
      .createQueryBuilder('u')
      .leftJoinAndSelect('u.user_roles', 'ur')
      .leftJoinAndSelect('ur.role', 'role')
      .where('u.tenant_id = :tenantId', { tenantId })
      .andWhere('u.is_active = true');

    if (targetMemberId) {
      usersQb.andWhere('u.id = :memberId', { memberId: targetMemberId });
    }

    if (query.search) {
      usersQb.andWhere(
        '(u.first_name ILIKE :search OR u.last_name ILIKE :search OR u.email ILIKE :search)',
        { search: `%${query.search}%` },
      );
    }

    const allMembers = await usersQb.getMany();
    const memberIds = allMembers.map((m) => m.id);

    if (memberIds.length === 0) {
      return {
        summary: {
          totalLeadsCurrentlyAssigned: 0,
          totalLeadsTaken: 0,
          totalLeadsEverAssigned: 0,
          totalUniqueLeadsHandled: 0,
          totalCallsAndUpdates: 0,
          totalInterested: 0,
          totalNotInterested: 0,
          totalBusy: 0,
          totalNotAttend: 0,
          totalFollowupsScheduled: 0,
          totalFollowupsCompleted: 0,
          totalFollowupsPending: 0,
          totalFollowupsOverdue: 0,
          totalClientsConverted: 0,
          totalClientsCurrentlyOwned: 0,
          totalClientsCompleted: 0,
          totalClientsCancelled: 0,
          overallConversionRate: '0.0%',
        },
        members: [],
        total: 0,
        page: Number(query.page) || 1,
        limit: Number(query.limit) || 20,
      };
    }

    // Date range boundaries
    const dateParams: { start?: Date; end?: Date } = {};
    if (query.startDate) {
      dateParams.start = new Date(query.startDate);
    }
    if (query.endDate) {
      const eDate = new Date(query.endDate);
      eDate.setHours(23, 59, 59, 999);
      dateParams.end = eDate;
    }

    // 1. Leads Currently Assigned per member
    const currentAssignedRaw = await this.dataSource
      .createQueryBuilder()
      .select('l.assigned_to', 'member_id')
      .addSelect('COUNT(DISTINCT l.id)', 'count')
      .from(Lead, 'l')
      .where('l.tenant_id = :tenantId', { tenantId })
      .andWhere('l.assigned_to IN (:...memberIds)', { memberIds })
      .groupBy('l.assigned_to')
      .getRawMany();
    const currentAssignedMap = new Map(currentAssignedRaw.map((r) => [r.member_id, parseInt(r.count, 10)]));

    // 2. Leads Taken / Self-Claimed in date range
    const selfClaimQb = this.dataSource
      .createQueryBuilder()
      .select('lah.new_assigned_to', 'member_id')
      .addSelect('COUNT(DISTINCT lah.lead_id)', 'count')
      .from('lead_assignment_history', 'lah')
      .where('lah.tenant_id = :tenantId', { tenantId })
      .andWhere("lah.assignment_type = 'SELF_CLAIM'")
      .andWhere('lah.new_assigned_to IN (:...memberIds)', { memberIds });
    if (dateParams.start) selfClaimQb.andWhere('lah.created_at >= :start', { start: dateParams.start });
    if (dateParams.end) selfClaimQb.andWhere('lah.created_at <= :end', { end: dateParams.end });
    const selfClaimRaw = await selfClaimQb.groupBy('lah.new_assigned_to').getRawMany();
    const selfClaimMap = new Map(selfClaimRaw.map((r) => [r.member_id, parseInt(r.count, 10)]));

    // 3. Leads Ever Assigned in date range
    const everAssignedQb = this.dataSource
      .createQueryBuilder()
      .select('lah.new_assigned_to', 'member_id')
      .addSelect('COUNT(DISTINCT lah.lead_id)', 'count')
      .from('lead_assignment_history', 'lah')
      .where('lah.tenant_id = :tenantId', { tenantId })
      .andWhere('lah.new_assigned_to IN (:...memberIds)', { memberIds });
    if (dateParams.start) everAssignedQb.andWhere('lah.created_at >= :start', { start: dateParams.start });
    if (dateParams.end) everAssignedQb.andWhere('lah.created_at <= :end', { end: dateParams.end });
    const everAssignedRaw = await everAssignedQb.groupBy('lah.new_assigned_to').getRawMany();
    const everAssignedMap = new Map(everAssignedRaw.map((r) => [r.member_id, parseInt(r.count, 10)]));

    // 4. Unique Leads Handled & Total Calls / Status Updates from Activity History & Call History
    const activityQb = this.dataSource
      .createQueryBuilder()
      .select('act.actor_id', 'member_id')
      .addSelect('COUNT(DISTINCT act.lead_id)', 'unique_leads')
      .addSelect('COUNT(act.id)', 'total_events')
      .from('lead_activity_history', 'act')
      .where('act.tenant_id = :tenantId', { tenantId })
      .andWhere('act.actor_id IN (:...memberIds)', { memberIds });
    if (dateParams.start) activityQb.andWhere('act.created_at >= :start', { start: dateParams.start });
    if (dateParams.end) activityQb.andWhere('act.created_at <= :end', { end: dateParams.end });
    const activityRaw = await activityQb.groupBy('act.actor_id').getRawMany();
    const activityMap = new Map(
      activityRaw.map((r) => [
        r.member_id,
        { uniqueLeads: parseInt(r.unique_leads, 10), totalEvents: parseInt(r.total_events, 10) },
      ]),
    );

    // Call History for granular outcomes (INTERESTED, NOT_INTERESTED, BUSY, NOT_ATTEND)
    const callsQb = this.dataSource
      .createQueryBuilder()
      .select('ch.called_by', 'member_id')
      .addSelect('ch.outcome', 'outcome')
      .addSelect('COUNT(ch.id)', 'count')
      .from(LeadCallHistory, 'ch')
      .innerJoin(Lead, 'l', 'l.id = ch.lead_id')
      .where('l.tenant_id = :tenantId', { tenantId })
      .andWhere('ch.called_by IN (:...memberIds)', { memberIds });
    if (dateParams.start) callsQb.andWhere('ch.called_at >= :start', { start: dateParams.start });
    if (dateParams.end) callsQb.andWhere('ch.called_at <= :end', { end: dateParams.end });
    const callsRaw = await callsQb.groupBy('ch.called_by').addGroupBy('ch.outcome').getRawMany();

    const outcomesMap = new Map<
      string,
      {
        interested: number;
        notInterested: number;
        busy: number;
        notAttend: number;
        totalCalls: number;
      }
    >();
    for (const r of callsRaw) {
      const cur = outcomesMap.get(r.member_id) || {
        interested: 0,
        notInterested: 0,
        busy: 0,
        notAttend: 0,
        totalCalls: 0,
      };
      const count = parseInt(r.count, 10);
      cur.totalCalls += count;
      if (r.outcome === 'INTERESTED') cur.interested += count;
      else if (r.outcome === 'NOT_INTERESTED') cur.notInterested += count;
      else if (r.outcome === 'BUSY') cur.busy += count;
      else if (r.outcome === 'NOT_ATTEND') cur.notAttend += count;
      outcomesMap.set(r.member_id, cur);
    }

    // 5. Follow-ups metrics
    const followupsScheduledQb = this.dataSource
      .createQueryBuilder()
      .select('f.assigned_to', 'member_id')
      .addSelect('COUNT(f.id)', 'count')
      .from(LeadFollowup, 'f')
      .where('f.tenant_id = :tenantId', { tenantId })
      .andWhere('f.assigned_to IN (:...memberIds)', { memberIds });
    if (dateParams.start) followupsScheduledQb.andWhere('f.created_at >= :start', { start: dateParams.start });
    if (dateParams.end) followupsScheduledQb.andWhere('f.created_at <= :end', { end: dateParams.end });
    const followupsScheduledRaw = await followupsScheduledQb.groupBy('f.assigned_to').getRawMany();
    const followupsScheduledMap = new Map(followupsScheduledRaw.map((r) => [r.member_id, parseInt(r.count, 10)]));

    const followupsCompletedQb = this.dataSource
      .createQueryBuilder()
      .select('f.assigned_to', 'member_id')
      .addSelect('COUNT(f.id)', 'count')
      .from(LeadFollowup, 'f')
      .where('f.tenant_id = :tenantId', { tenantId })
      .andWhere("f.status = 'COMPLETED'")
      .andWhere('f.assigned_to IN (:...memberIds)', { memberIds });
    if (dateParams.start) followupsCompletedQb.andWhere('f.completed_at >= :start', { start: dateParams.start });
    if (dateParams.end) followupsCompletedQb.andWhere('f.completed_at <= :end', { end: dateParams.end });
    const followupsCompletedRaw = await followupsCompletedQb.groupBy('f.assigned_to').getRawMany();
    const followupsCompletedMap = new Map(followupsCompletedRaw.map((r) => [r.member_id, parseInt(r.count, 10)]));

    // Pending & Overdue Follow-ups (current state)
    const followupsPendingRaw = await this.dataSource
      .createQueryBuilder()
      .select('f.assigned_to', 'member_id')
      .addSelect('COUNT(f.id)', 'pending_count')
      .addSelect(
        "SUM(CASE WHEN (f.scheduled_at AT TIME ZONE 'Asia/Kolkata')::date < (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Kolkata')::date THEN 1 ELSE 0 END)",
        'overdue_count',
      )
      .from(LeadFollowup, 'f')
      .where('f.tenant_id = :tenantId', { tenantId })
      .andWhere("f.status = 'PENDING'")
      .andWhere('f.assigned_to IN (:...memberIds)', { memberIds })
      .groupBy('f.assigned_to')
      .getRawMany();
    const followupsPendingMap = new Map(
      followupsPendingRaw.map((r) => [
        r.member_id,
        { pending: parseInt(r.pending_count, 10), overdue: parseInt(r.overdue_count, 10) || 0 },
      ]),
    );

    // 6. Clients metrics
    const clientsConvertedQb = this.dataSource
      .createQueryBuilder()
      .select('c.converted_by', 'member_id')
      .addSelect('COUNT(DISTINCT c.id)', 'count')
      .from(Client, 'c')
      .where('c.tenant_id = :tenantId', { tenantId })
      .andWhere('c.converted_by IN (:...memberIds)', { memberIds });
    if (dateParams.start) clientsConvertedQb.andWhere('c.converted_at >= :start', { start: dateParams.start });
    if (dateParams.end) clientsConvertedQb.andWhere('c.converted_at <= :end', { end: dateParams.end });
    const clientsConvertedRaw = await clientsConvertedQb.groupBy('c.converted_by').getRawMany();
    const clientsConvertedMap = new Map(clientsConvertedRaw.map((r) => [r.member_id, parseInt(r.count, 10)]));

    const clientsOwnedRaw = await this.dataSource
      .createQueryBuilder()
      .select('c.assigned_to', 'member_id')
      .addSelect('COUNT(DISTINCT c.id)', 'count')
      .from(Client, 'c')
      .where('c.tenant_id = :tenantId', { tenantId })
      .andWhere('c.assigned_to IN (:...memberIds)', { memberIds })
      .groupBy('c.assigned_to')
      .getRawMany();
    const clientsOwnedMap = new Map(clientsOwnedRaw.map((r) => [r.member_id, parseInt(r.count, 10)]));

    const clientsCompletedQb = this.dataSource
      .createQueryBuilder()
      .select('c.completed_by', 'member_id')
      .addSelect('COUNT(DISTINCT c.id)', 'count')
      .from(Client, 'c')
      .where('c.tenant_id = :tenantId', { tenantId })
      .andWhere("c.status = 'COMPLETED'")
      .andWhere('c.completed_by IN (:...memberIds)', { memberIds });
    if (dateParams.start) clientsCompletedQb.andWhere('c.updated_at >= :start', { start: dateParams.start });
    if (dateParams.end) clientsCompletedQb.andWhere('c.updated_at <= :end', { end: dateParams.end });
    const clientsCompletedRaw = await clientsCompletedQb.groupBy('c.completed_by').getRawMany();
    const clientsCompletedMap = new Map(clientsCompletedRaw.map((r) => [r.member_id, parseInt(r.count, 10)]));

    const clientsCancelledQb = this.dataSource
      .createQueryBuilder()
      .select('c.cancelled_by', 'member_id')
      .addSelect('COUNT(DISTINCT c.id)', 'count')
      .from(Client, 'c')
      .where('c.tenant_id = :tenantId', { tenantId })
      .andWhere("c.status IN ('CANCELLED_BY_CLIENT', 'CANCELLED_BY_BTS')")
      .andWhere('c.cancelled_by IN (:...memberIds)', { memberIds });
    if (dateParams.start) clientsCancelledQb.andWhere('c.updated_at >= :start', { start: dateParams.start });
    if (dateParams.end) clientsCancelledQb.andWhere('c.updated_at <= :end', { end: dateParams.end });
    const clientsCancelledRaw = await clientsCancelledQb.groupBy('c.cancelled_by').getRawMany();
    const clientsCancelledMap = new Map(clientsCancelledRaw.map((r) => [r.member_id, parseInt(r.count, 10)]));

    // Build per-member items
    const membersData = allMembers.map((member) => {
      const act = activityMap.get(member.id);
      const outcomes = outcomesMap.get(member.id);
      const fPending = followupsPendingMap.get(member.id);

      const leadsCurrentlyAssigned = currentAssignedMap.get(member.id) || 0;
      const leadsTaken = selfClaimMap.get(member.id) || 0;
      const leadsEverAssigned = everAssignedMap.get(member.id) || 0;

      const uniqueLeadsHandled = Math.max(
        act?.uniqueLeads || 0,
        outcomes?.totalCalls ? 1 : 0,
      );
      const totalCallsAndUpdates = (act?.totalEvents || 0) + (outcomes?.totalCalls || 0);

      const interestedLeads = outcomes?.interested || 0;
      const notInterestedLeads = outcomes?.notInterested || 0;
      const busyLeads = outcomes?.busy || 0;
      const notAttendLeads = outcomes?.notAttend || 0;

      const followupsScheduled = followupsScheduledMap.get(member.id) || 0;
      const followupsCompleted = followupsCompletedMap.get(member.id) || 0;
      const followupsPending = fPending?.pending || 0;
      const followupsOverdue = fPending?.overdue || 0;

      const clientsConverted = clientsConvertedMap.get(member.id) || 0;
      const clientsCurrentlyOwned = clientsOwnedMap.get(member.id) || 0;
      const clientsCompleted = clientsCompletedMap.get(member.id) || 0;
      const clientsCancelled = clientsCancelledMap.get(member.id) || 0;

      const conversionRate =
        uniqueLeadsHandled > 0
          ? `${((clientsConverted / uniqueLeadsHandled) * 100).toFixed(1)}%`
          : 'N/A';

      const primaryRole =
        member.user_roles?.find((ur) => ur.role?.is_active)?.role?.code || 'TEAM_MEMBER';

      return {
        memberId: member.id,
        name: `${member.first_name} ${member.last_name || ''}`.trim(),
        email: member.email,
        phone: member.phone || null,
        role: primaryRole,
        leadsCurrentlyAssigned,
        leadsTaken,
        leadsEverAssigned,
        uniqueLeadsHandled,
        totalCallsAndUpdates,
        interestedLeads,
        notInterestedLeads,
        busyLeads,
        notAttendLeads,
        followupsScheduled,
        followupsCompleted,
        followupsPending,
        followupsOverdue,
        clientsConverted,
        clientsCurrentlyOwned,
        clientsCompleted,
        clientsCancelled,
        conversionRate,
      };
    });

    // Compute Summary totals across all members
    const summary = membersData.reduce(
      (acc, m) => {
        acc.totalLeadsCurrentlyAssigned += m.leadsCurrentlyAssigned;
        acc.totalLeadsTaken += m.leadsTaken;
        acc.totalLeadsEverAssigned += m.leadsEverAssigned;
        acc.totalUniqueLeadsHandled += m.uniqueLeadsHandled;
        acc.totalCallsAndUpdates += m.totalCallsAndUpdates;
        acc.totalInterested += m.interestedLeads;
        acc.totalNotInterested += m.notInterestedLeads;
        acc.totalBusy += m.busyLeads;
        acc.totalNotAttend += m.notAttendLeads;
        acc.totalFollowupsScheduled += m.followupsScheduled;
        acc.totalFollowupsCompleted += m.followupsCompleted;
        acc.totalFollowupsPending += m.followupsPending;
        acc.totalFollowupsOverdue += m.followupsOverdue;
        acc.totalClientsConverted += m.clientsConverted;
        acc.totalClientsCurrentlyOwned += m.clientsCurrentlyOwned;
        acc.totalClientsCompleted += m.clientsCompleted;
        acc.totalClientsCancelled += m.clientsCancelled;
        return acc;
      },
      {
        totalLeadsCurrentlyAssigned: 0,
        totalLeadsTaken: 0,
        totalLeadsEverAssigned: 0,
        totalUniqueLeadsHandled: 0,
        totalCallsAndUpdates: 0,
        totalInterested: 0,
        totalNotInterested: 0,
        totalBusy: 0,
        totalNotAttend: 0,
        totalFollowupsScheduled: 0,
        totalFollowupsCompleted: 0,
        totalFollowupsPending: 0,
        totalFollowupsOverdue: 0,
        totalClientsConverted: 0,
        totalClientsCurrentlyOwned: 0,
        totalClientsCompleted: 0,
        totalClientsCancelled: 0,
        overallConversionRate: '0.0%',
      },
    );

    summary.overallConversionRate =
      summary.totalUniqueLeadsHandled > 0
        ? `${((summary.totalClientsConverted / summary.totalUniqueLeadsHandled) * 100).toFixed(1)}%`
        : '0.0%';

    // Pagination
    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.max(1, Math.min(100, Number(query.limit) || 20));
    const skip = (page - 1) * limit;
    const paginatedMembers = membersData.slice(skip, skip + limit);

    return {
      summary,
      members: paginatedMembers,
      total: membersData.length,
      page,
      limit,
    };
  }

  async exportTeamPerformanceCsv(
    tenantId: string,
    query: QueryTeamPerformanceDto,
    currentUser?: { id: string; roles?: string[]; permissions?: string[] },
  ): Promise<string> {
    const report = await this.getTeamPerformance(
      tenantId,
      { ...query, page: 1, limit: 10000 },
      currentUser,
    );

    const headers = [
      'Team Member',
      'Email',
      'Role',
      'Leads Currently Assigned',
      'Leads Taken (Self-Claimed)',
      'Leads Ever Assigned',
      'Unique Leads Handled',
      'Total Calls / Updates',
      'Interested Leads',
      'Not Interested Leads',
      'Busy Leads',
      'Not Attend Leads',
      'Follow-ups Scheduled',
      'Follow-ups Completed',
      'Follow-ups Pending',
      'Follow-ups Overdue',
      'Clients Converted',
      'Clients Currently Owned',
      'Clients Completed',
      'Clients Cancelled',
      'Conversion Rate',
    ];

    const escapeCsv = (val: any) => {
      if (val === null || val === undefined) return '""';
      const str = String(val).replace(/"/g, '""');
      return `"${str}"`;
    };

    const rows = report.members.map((m) => [
      escapeCsv(m.name),
      escapeCsv(m.email),
      escapeCsv(m.role),
      escapeCsv(m.leadsCurrentlyAssigned),
      escapeCsv(m.leadsTaken),
      escapeCsv(m.leadsEverAssigned),
      escapeCsv(m.uniqueLeadsHandled),
      escapeCsv(m.totalCallsAndUpdates),
      escapeCsv(m.interestedLeads),
      escapeCsv(m.notInterestedLeads),
      escapeCsv(m.busyLeads),
      escapeCsv(m.notAttendLeads),
      escapeCsv(m.followupsScheduled),
      escapeCsv(m.followupsCompleted),
      escapeCsv(m.followupsPending),
      escapeCsv(m.followupsOverdue),
      escapeCsv(m.clientsConverted),
      escapeCsv(m.clientsCurrentlyOwned),
      escapeCsv(m.clientsCompleted),
      escapeCsv(m.clientsCancelled),
      escapeCsv(m.conversionRate),
    ]);

    return [headers.join(','), ...rows.map((r) => r.join(','))].join('\r\n');
  }
}
