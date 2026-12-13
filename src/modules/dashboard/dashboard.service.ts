import { Injectable } from '@nestjs/common';
import { ReportsService } from '../reports/reports.service';

export interface DashboardSummaryResponse {
  metrics: {
    totalLeads: number;
    newLeads: number;
    interestedLeads: number;
    pendingFollowups: number;
    totalClients: number;
    activeClients: number;
    completedClients: number;
  };
  statusCounts: Record<string, number>;
  todaysFollowups: any[];
  recentLeads: any[];
}

@Injectable()
export class DashboardService {
  constructor(private readonly reportsService: ReportsService) {}

  async getSummary(tenantId: string): Promise<DashboardSummaryResponse> {
    return this.reportsService.getDashboardData(tenantId);
  }
}
