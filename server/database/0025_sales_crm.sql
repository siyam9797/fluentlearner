-- Sales role and CRM tables (mirrors Lead_Management_Sass). Apply by hand; do not use db:push.
-- Run once. (The role change can be repeated; the CREATE INDEX lines cannot.)

ALTER TABLE `users`
  MODIFY COLUMN `role` ENUM('super_admin','admin','marketing','sales','staff','mentor','student') NOT NULL DEFAULT 'student';

ALTER TABLE `app_users`
  MODIFY COLUMN `role` ENUM('super_admin','admin','marketing','sales','staff','mentor','student') NOT NULL DEFAULT 'student';

CREATE TABLE IF NOT EXISTS `crm_activity` (
	`id` int AUTO_INCREMENT NOT NULL,
	`externalEventId` varchar(100),
	`leadId` int NOT NULL,
	`actorId` int,
	`creditedToId` int,
	`eventType` varchar(40) NOT NULL,
	`isCreationOnly` boolean NOT NULL DEFAULT false,
	`statusChanged` boolean NOT NULL DEFAULT false,
	`previousStatus` varchar(80),
	`newStatus` varchar(80),
	`fieldsChangedJson` text,
	`beforeJson` text,
	`afterJson` text,
	`summary` varchar(500),
	`importProvenance` varchar(255),
	`occurredAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `crm_activity_id` PRIMARY KEY(`id`),
	CONSTRAINT `crm_activity_external_uq` UNIQUE(`externalEventId`)
);

CREATE TABLE IF NOT EXISTS `crm_calls` (
	`id` int AUTO_INCREMENT NOT NULL,
	`leadId` int NOT NULL,
	`actorId` int NOT NULL,
	`ownerIdAtTime` int,
	`outcome` enum('CONNECTED','NO_ANSWER','BUSY','SWITCHED_OFF','WRONG_NUMBER','CALLBACK_REQUESTED','VOICEMAIL') NOT NULL,
	`durationSeconds` int,
	`note` varchar(500),
	`attemptedAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `crm_calls_id` PRIMARY KEY(`id`)
);

CREATE TABLE IF NOT EXISTS `crm_courses` (
	`id` int AUTO_INCREMENT NOT NULL,
	`name` varchar(150) NOT NULL,
	`code` varchar(50),
	`category` varchar(40) NOT NULL DEFAULT 'IELTS',
	`defaultFee` decimal(12,2),
	`duration` varchar(100),
	`totalClasses` varchar(100),
	`classSchedule` varchar(255),
	`modeAvailable` varchar(40) NOT NULL DEFAULT 'Both',
	`offerFee` decimal(12,2),
	`batchInfo` varchar(255),
	`description` text,
	`isActive` boolean NOT NULL DEFAULT true,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `crm_courses_id` PRIMARY KEY(`id`),
	CONSTRAINT `crm_courses_name_unique` UNIQUE(`name`)
);

CREATE TABLE IF NOT EXISTS `crm_enrollments` (
	`id` int AUTO_INCREMENT NOT NULL,
	`leadId` int NOT NULL,
	`enrolledById` int,
	`creditedToId` int,
	`courseName` varchar(191),
	`batchName` varchar(150),
	`mode` enum('Online','Offline','Undecided'),
	`agreedFee` decimal(12,2),
	`discount` decimal(12,2) NOT NULL DEFAULT '0.00',
	`financialsPendingReview` boolean NOT NULL DEFAULT false,
	`status` enum('ACTIVE','REVERSED') NOT NULL DEFAULT 'ACTIVE',
	`reversedAt` timestamp,
	`reversedById` int,
	`reversalReason` varchar(500),
	`isLegacyImported` boolean NOT NULL DEFAULT false,
	`websiteEnrollmentId` int,
	`enrolledAt` timestamp NOT NULL DEFAULT (now()),
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `crm_enrollments_id` PRIMARY KEY(`id`)
);

CREATE TABLE IF NOT EXISTS `crm_follow_ups` (
	`id` int AUTO_INCREMENT NOT NULL,
	`leadId` int NOT NULL,
	`scheduledById` int,
	`assignedToId` int,
	`dueAt` timestamp NOT NULL,
	`type` enum('CALLBACK','DEMO','MENTOR_MEETING','PAYMENT_DUE','GENERAL') NOT NULL DEFAULT 'CALLBACK',
	`note` varchar(500),
	`status` enum('PENDING','COMPLETED','CANCELLED','SUPERSEDED') NOT NULL DEFAULT 'PENDING',
	`completedAt` timestamp,
	`completedById` int,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `crm_follow_ups_id` PRIMARY KEY(`id`)
);

CREATE TABLE IF NOT EXISTS `crm_lead_notes` (
	`id` int AUTO_INCREMENT NOT NULL,
	`leadId` int NOT NULL,
	`authorId` int,
	`ownerIdAtTime` int,
	`body` text NOT NULL,
	`isLegacyImported` boolean NOT NULL DEFAULT false,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `crm_lead_notes_id` PRIMARY KEY(`id`)
);

CREATE TABLE IF NOT EXISTS `crm_leads` (
	`id` int AUTO_INCREMENT NOT NULL,
	`externalLeadId` varchar(32) NOT NULL,
	`createdById` int,
	`assignedToId` int,
	`name` varchar(191),
	`rawPhone` varchar(64),
	`normalizedPhone` varchar(32),
	`whatsappUsername` varchar(100),
	`whatsappOptIn` boolean NOT NULL DEFAULT true,
	`whatsappOptedOutAt` timestamp,
	`whatsappLastInboundAt` timestamp,
	`address` varchar(500),
	`leadSource` varchar(120),
	`courseId` int,
	`courseName` varchar(191),
	`leadType` varchar(40) NOT NULL DEFAULT 'IELTS',
	`mode` enum('Online','Offline','Undecided'),
	`status` varchar(80) NOT NULL DEFAULT 'New Lead',
	`priority` enum('Highly interested','Mid interested','Low interested'),
	`nextFollowupAt` timestamp,
	`callAttempts` int NOT NULL DEFAULT 0,
	`courseFee` decimal(12,2),
	`discount` decimal(12,2) NOT NULL DEFAULT '0.00',
	`openingPaid` decimal(12,2) NOT NULL DEFAULT '0.00',
	`paid` decimal(12,2) NOT NULL DEFAULT '0.00',
	`due` decimal(12,2),
	`batchName` varchar(150),
	`needsReview` boolean NOT NULL DEFAULT false,
	`reviewReasonsJson` text,
	`isImported` boolean NOT NULL DEFAULT false,
	`hasLegacyUntrackedHistory` boolean NOT NULL DEFAULT false,
	`legacyConversationNotes` text,
	`legacyJson` text,
	`isArchived` boolean NOT NULL DEFAULT false,
	`archivedAt` timestamp,
	`archivedById` int,
	`version` int NOT NULL DEFAULT 1,
	`lastMeaningfulUpdatedAt` timestamp,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `crm_leads_id` PRIMARY KEY(`id`),
	CONSTRAINT `crm_leads_external_uq` UNIQUE(`externalLeadId`),
	CONSTRAINT `crm_leads_phone_uq` UNIQUE(`normalizedPhone`),
	CONSTRAINT `crm_leads_wa_uq` UNIQUE(`whatsappUsername`)
);

CREATE TABLE IF NOT EXISTS `crm_message_reads` (
	`messageId` int NOT NULL,
	`userId` int NOT NULL,
	`readAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `crm_message_reads_uq` UNIQUE(`messageId`,`userId`)
);

CREATE TABLE IF NOT EXISTS `crm_messages` (
	`id` int AUTO_INCREMENT NOT NULL,
	`senderId` int NOT NULL,
	`target` enum('ALL','SPECIFIC') NOT NULL DEFAULT 'ALL',
	`recipientId` int,
	`title` varchar(200),
	`body` text NOT NULL,
	`priority` enum('NORMAL','IMPORTANT','URGENT') NOT NULL DEFAULT 'NORMAL',
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `crm_messages_id` PRIMARY KEY(`id`)
);

CREATE TABLE IF NOT EXISTS `crm_payments` (
	`id` int AUTO_INCREMENT NOT NULL,
	`leadId` int NOT NULL,
	`enrollmentId` int,
	`recordedById` int,
	`creditedToId` int,
	`entryType` enum('PAYMENT','REFUND','ADJUSTMENT') NOT NULL DEFAULT 'PAYMENT',
	`amount` decimal(12,2) NOT NULL,
	`method` enum('CASH','BKASH','NAGAD','ROCKET','BANK_TRANSFER','CARD','OTHER') NOT NULL DEFAULT 'BKASH',
	`referenceNo` varchar(120),
	`note` varchar(500),
	`paidAt` timestamp NOT NULL DEFAULT (now()),
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `crm_payments_id` PRIMARY KEY(`id`)
);

CREATE TABLE IF NOT EXISTS `crm_presence` (
	`id` int AUTO_INCREMENT NOT NULL,
	`userId` int NOT NULL,
	`sessionId` varchar(128),
	`onlineAt` timestamp NOT NULL,
	`lastActiveAt` timestamp NOT NULL,
	`offlineAt` timestamp,
	CONSTRAINT `crm_presence_id` PRIMARY KEY(`id`)
);

CREATE TABLE IF NOT EXISTS `crm_transfers` (
	`id` int AUTO_INCREMENT NOT NULL,
	`leadId` int NOT NULL,
	`fromId` int,
	`toId` int NOT NULL,
	`actorId` int NOT NULL,
	`note` varchar(500),
	`transferredAt` timestamp NOT NULL DEFAULT (now()),
	`seenByRecipientAt` timestamp,
	CONSTRAINT `crm_transfers_id` PRIMARY KEY(`id`)
);

CREATE TABLE IF NOT EXISTS `crm_wa_batches` (
	`id` int AUTO_INCREMENT NOT NULL,
	`actorId` int NOT NULL,
	`idempotencyKey` varchar(128) NOT NULL,
	`sendMode` enum('TEXT','TEMPLATE') NOT NULL,
	`messageBody` text,
	`templateId` int,
	`templateName` varchar(120),
	`fallbackTemplateId` int,
	`templateParamsJson` text,
	`requestedCount` int NOT NULL DEFAULT 0,
	`acceptedCount` int NOT NULL DEFAULT 0,
	`skippedCount` int NOT NULL DEFAULT 0,
	`failedCount` int NOT NULL DEFAULT 0,
	`status` enum('PROCESSING','COMPLETED') NOT NULL DEFAULT 'PROCESSING',
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`completedAt` timestamp,
	CONSTRAINT `crm_wa_batches_id` PRIMARY KEY(`id`),
	CONSTRAINT `crm_wa_batches_uq` UNIQUE(`actorId`,`idempotencyKey`)
);

CREATE TABLE IF NOT EXISTS `crm_wa_recipients` (
	`id` int AUTO_INCREMENT NOT NULL,
	`batchId` int NOT NULL,
	`requestedLeadId` int NOT NULL,
	`leadId` int,
	`phoneE164` varchar(24),
	`dedupPhoneKey` varchar(24),
	`deliveryChannel` enum('TEXT','TEMPLATE'),
	`renderedMessage` text,
	`status` enum('PENDING','SENDING','ACCEPTED','DELIVERED','READ','SKIPPED','FAILED') NOT NULL DEFAULT 'PENDING',
	`skipReason` varchar(64),
	`errorCode` varchar(80),
	`errorMessage` varchar(300),
	`providerMessageId` varchar(160),
	`acceptedAt` timestamp,
	`deliveredAt` timestamp,
	`readAt` timestamp,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `crm_wa_recipients_id` PRIMARY KEY(`id`),
	CONSTRAINT `crm_wa_recipients_uq` UNIQUE(`batchId`,`dedupPhoneKey`)
);

CREATE TABLE IF NOT EXISTS `crm_wa_templates` (
	`id` int AUTO_INCREMENT NOT NULL,
	`name` varchar(120) NOT NULL,
	`displayName` varchar(160) NOT NULL,
	`languageCode` varchar(16) NOT NULL DEFAULT 'en',
	`category` enum('UTILITY','MARKETING') NOT NULL DEFAULT 'UTILITY',
	`bodyPreview` text NOT NULL,
	`variableNamesJson` text NOT NULL,
	`approvalStatus` enum('APPROVED','PENDING','REJECTED') NOT NULL DEFAULT 'APPROVED',
	`isActive` boolean NOT NULL DEFAULT true,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `crm_wa_templates_id` PRIMARY KEY(`id`),
	CONSTRAINT `crm_wa_templates_uq` UNIQUE(`name`,`languageCode`)
);

CREATE INDEX `crm_activity_time_idx` ON `crm_activity` (`occurredAt`,`creditedToId`);

CREATE INDEX `crm_activity_lead_idx` ON `crm_activity` (`leadId`,`occurredAt`);

CREATE INDEX `crm_activity_type_idx` ON `crm_activity` (`eventType`,`occurredAt`);

CREATE INDEX `crm_calls_lead_idx` ON `crm_calls` (`leadId`,`attemptedAt`);

CREATE INDEX `crm_calls_owner_idx` ON `crm_calls` (`ownerIdAtTime`,`attemptedAt`);

CREATE INDEX `crm_enrollments_lead_idx` ON `crm_enrollments` (`leadId`,`status`);

CREATE INDEX `crm_enrollments_credit_idx` ON `crm_enrollments` (`creditedToId`,`status`,`enrolledAt`);

CREATE INDEX `crm_followups_lead_idx` ON `crm_follow_ups` (`leadId`,`status`);

CREATE INDEX `crm_followups_owner_due_idx` ON `crm_follow_ups` (`assignedToId`,`status`,`dueAt`);

CREATE INDEX `crm_notes_lead_idx` ON `crm_lead_notes` (`leadId`,`createdAt`);

CREATE INDEX `crm_leads_owner_status_idx` ON `crm_leads` (`assignedToId`,`status`);

CREATE INDEX `crm_leads_followup_idx` ON `crm_leads` (`assignedToId`,`nextFollowupAt`);

CREATE INDEX `crm_leads_source_idx` ON `crm_leads` (`leadSource`);

CREATE INDEX `crm_leads_archived_idx` ON `crm_leads` (`isArchived`,`status`);

CREATE INDEX `crm_leads_review_idx` ON `crm_leads` (`needsReview`);

CREATE INDEX `crm_messages_idx` ON `crm_messages` (`target`,`recipientId`,`createdAt`);

CREATE INDEX `crm_payments_lead_idx` ON `crm_payments` (`leadId`,`paidAt`);

CREATE INDEX `crm_payments_paid_idx` ON `crm_payments` (`paidAt`);

CREATE INDEX `crm_presence_user_idx` ON `crm_presence` (`userId`,`onlineAt`);

CREATE INDEX `crm_presence_time_idx` ON `crm_presence` (`onlineAt`);

CREATE INDEX `crm_transfers_lead_idx` ON `crm_transfers` (`leadId`,`transferredAt`);

CREATE INDEX `crm_transfers_unseen_idx` ON `crm_transfers` (`toId`,`seenByRecipientAt`);

CREATE INDEX `crm_wa_recipients_msg_idx` ON `crm_wa_recipients` (`providerMessageId`);
