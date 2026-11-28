import { Module } from "@nestjs/common";
import { StaffController } from "./staff.controller";
import { StaffService } from "./staff.service";
import { PlatformUsersController } from "./platform-users.controller";
import { MediaCleanupService } from "./media-cleanup.service";
import { SuperadminController } from "./superadmin.controller";

@Module({ controllers: [StaffController, PlatformUsersController, SuperadminController], providers: [StaffService, MediaCleanupService] })
export class WorkforceModule { }

