import { type DynamicModule, Global, Module } from '@nestjs/common';
import { APP_FILTER, APP_GUARD, APP_PIPE } from '@nestjs/core';
import { MulterModule } from '@nestjs/platform-express';
import {
  MyAccountController,
  RegistrationController,
  SessionController,
} from './accounts/accounts.controller.js';
import { AuthService } from './accounts/auth.service.js';
import { MyAccountService } from './accounts/my-account.service.js';
import { RegistrationService } from './accounts/registration.service.js';
import { AnnouncementsController } from './announcements/announcements.controller.js';
import { AdminChallengesService } from './challenges/admin-challenges.service.js';
import { AdminChallengesController, ChallengesController } from './challenges/challenges.controller.js';
import { ChallengesService } from './challenges/challenges.service.js';
import { ModulesController } from './challenges/modules.controller.js';
import { AccessGuard } from './core/access.js';
import { Config } from './core/config.js';
import { Database } from './core/database.js';
import { Directory } from './core/directory.js';
import { ErrorFilter, validationPipe } from './core/errors.js';
import { Limits } from './core/limits.js';
import { LiveBus } from './core/live-bus.js';
import { Maintenance } from './core/maintenance.js';
import { AdminEventsController } from './events/events.controller.js';
import { EventsService } from './events/events.service.js';
import { FieldsController } from './fields/fields.controller.js';
import { FileStorage } from './files/file-storage.js';
import { UploadOptions } from './files/uploads.js';
import { HealthController } from './health.controller.js';
import { ListsController } from './lists/lists.controller.js';
import { OrganizationsController, ProfileController } from './organizations/organizations.controller.js';
import { OrganizationsService } from './organizations/organizations.service.js';
import { InvitationsService } from './people/invitations.service.js';
import { AdminPeopleController, InvitationsController } from './people/people.controller.js';
import { PeopleService } from './people/people.service.js';
import { OverviewService } from './reports/overview.service.js';
import { ReportService } from './reports/report.service.js';
import { ReportsController } from './reports/reports.controller.js';
import { ScoreboardController } from './scoreboard/scoreboard.controller.js';
import { ScoreboardService } from './scoreboard/scoreboard.service.js';
import { SitesController } from './sites/sites.controller.js';
import { SitesService } from './sites/sites.service.js';
import { SubmissionsController } from './submissions/submissions.controller.js';
import { SubmissionsService } from './submissions/submissions.service.js';
import { AdminTeamsService } from './teams/admin-teams.service.js';
import { AdminTeamsController, TeamsController } from './teams/teams.controller.js';
import { TeamsService } from './teams/teams.service.js';
import { WebCopiesService } from './web-copies/web-copies.service.js';

/** Lo que usan todos los servicios: configuración, base de datos, avisos en vivo y archivos. */
@Global()
@Module({})
class CoreModule {}

function coreModule(config: Config): DynamicModule {
  const services = [Database, LiveBus, Limits, Directory, Maintenance, FileStorage];
  return {
    module: CoreModule,
    providers: [{ provide: Config, useValue: config }, ...services],
    exports: [Config, ...services],
  };
}

@Module({
  controllers: [
    HealthController,
    OrganizationsController,
    ProfileController,
    SessionController,
    RegistrationController,
    MyAccountController,
    ChallengesController,
    AdminChallengesController,
    ModulesController,
    SitesController,
    SubmissionsController,
    ScoreboardController,
    TeamsController,
    AdminTeamsController,
    AnnouncementsController,
    AdminEventsController,
    AdminPeopleController,
    InvitationsController,
    FieldsController,
    ListsController,
    ReportsController,
  ],
  providers: [
    AuthService,
    RegistrationService,
    MyAccountService,
    OrganizationsService,
    EventsService,
    PeopleService,
    InvitationsService,
    TeamsService,
    AdminTeamsService,
    ChallengesService,
    AdminChallengesService,
    SitesService,
    SubmissionsService,
    WebCopiesService,
    ScoreboardService,
    OverviewService,
    ReportService,
    { provide: APP_GUARD, useClass: AccessGuard },
    { provide: APP_FILTER, useClass: ErrorFilter },
    { provide: APP_PIPE, useValue: validationPipe },
  ],
})
class AppModule {}

export const appModule = (config: Config): DynamicModule => ({
  module: AppModule,
  imports: [coreModule(config), MulterModule.registerAsync({ useClass: UploadOptions })],
});
