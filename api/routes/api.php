<?php

use App\Modules\Addresses\Http\Controllers\AddressLookupController;
use App\Modules\Analytics\Http\Controllers\OperationsDashboardController;
use App\Modules\Analytics\Http\Controllers\TodayController;
use App\Modules\Assessments\Http\Controllers\AssessmentResponseController;
use App\Modules\Assessments\Http\Controllers\AssessmentTemplateController;
use App\Modules\Audit\Http\Controllers\AuditLogController;
use App\Modules\Billing\Http\Controllers\FunderController;
use App\Modules\Billing\Http\Controllers\InvoiceController;
use App\Modules\CareNotes\Http\Controllers\CareNoteController;
use App\Modules\CarePlanning\Http\Controllers\CarePlanController;
use App\Modules\Communication\Http\Controllers\AnnouncementController;
use App\Modules\Compliance\Http\Controllers\ComplianceDocumentController;
use App\Modules\Compliance\Http\Controllers\ComplianceRequirementController;
use App\Modules\Consent\Http\Controllers\ConsentController;
use App\Modules\Documents\Http\Controllers\DocumentController;
use App\Modules\Hr\Http\Controllers\LeaveRequestController;
use App\Modules\Hr\Http\Controllers\StaffDocumentController;
use App\Modules\Identity\Http\Controllers\AuthController;
use App\Modules\Identity\Http\Controllers\TwoFactorController;
use App\Modules\Identity\Http\Controllers\UserRoleController;
use App\Modules\Incidents\Http\Controllers\IncidentController;
use App\Modules\Marketing\Http\Controllers\DemoRequestController;
use App\Modules\MedicalHistory\Http\Controllers\MedicalHistoryController;
use App\Modules\Medications\Http\Controllers\MedicationAdministrationController;
use App\Modules\Medications\Http\Controllers\MedicationController;
use App\Modules\Medications\Http\Controllers\MedicationEventController;
use App\Modules\Medications\Http\Controllers\MedicineSearchController;
use App\Modules\Observations\Http\Controllers\ClinicalAlertController;
use App\Modules\Observations\Http\Controllers\ObservationController;
use App\Modules\Organization\Http\Controllers\BranchController;
use App\Modules\Organization\Http\Controllers\DataMaintenanceController;
use App\Modules\Organization\Http\Controllers\DepartmentController;
use App\Modules\Organization\Http\Controllers\TenantController;
use App\Modules\Payroll\Http\Controllers\PayPeriodController;
use App\Modules\Payroll\Http\Controllers\PayslipController;
use App\Modules\Quality\Http\Controllers\ComplaintController;
use App\Modules\Quality\Http\Controllers\SpotCheckController;
use App\Modules\Reports\Http\Controllers\ReportGeneratorController;
use App\Modules\RiskAssessments\Http\Controllers\RiskAssessmentController;
use App\Modules\Rostering\Http\Controllers\ShiftController;
use App\Modules\Safeguarding\Http\Controllers\SafeguardingCaseController;
use App\Modules\ServiceUsers\Http\Controllers\FamilyPortalController;
use App\Modules\ServiceUsers\Http\Controllers\ServiceUserContactController;
use App\Modules\ServiceUsers\Http\Controllers\ServiceUserController;
use App\Modules\ServiceUsers\Http\Controllers\ServiceUserPhotoController;
use App\Modules\Staff\Http\Controllers\StaffController;
use App\Modules\Tracking\Http\Controllers\CarerLocationController;
use App\Modules\Tracking\Http\Controllers\DutyPeriodController;
use App\Modules\Training\Http\Controllers\TrainingCourseController;
use App\Modules\Training\Http\Controllers\TrainingRecordController;
use App\Modules\Visits\Http\Controllers\RouteController;
use App\Modules\Visits\Http\Controllers\ServiceUserVisitController;
use App\Modules\Visits\Http\Controllers\VisitCancellationController;
use App\Modules\Visits\Http\Controllers\VisitCheckInController;
use App\Modules\Visits\Http\Controllers\VisitController;
use App\Modules\Visits\Http\Controllers\VisitOverrideCodeController;
use Illuminate\Support\Facades\Route;

Route::prefix('v1')->group(function () {
    Route::post('/auth/login', [AuthController::class, 'login']);
    Route::post('/auth/register', [AuthController::class, 'register']);
    Route::post('/auth/two-factor-challenge', [AuthController::class, 'twoFactorChallenge']);
    Route::post('/demo-requests', [DemoRequestController::class, 'store']);

    Route::middleware(['auth:sanctum', 'tenant', 'session.timeout'])->group(function () {
        Route::post('/auth/logout', [AuthController::class, 'logout']);
        Route::get('/auth/me', [AuthController::class, 'me']);

        Route::prefix('account/two-factor')->group(function () {
            Route::post('/', [TwoFactorController::class, 'store']);
            Route::post('/confirm', [TwoFactorController::class, 'confirm']);
            Route::delete('/', [TwoFactorController::class, 'destroy']);
        });

        // A Family Member login only ever reaches these — everything else in
        // this file lives inside the nested 'staff-only' group below, which
        // 403s a Family Member outright (see App\Http\Middleware\StaffOnly).
        Route::prefix('family-portal')->group(function () {
            Route::get('/', [FamilyPortalController::class, 'index']);
            Route::get('/{serviceUser}', [FamilyPortalController::class, 'show']);
            Route::get('/{serviceUser}/documents/{document}/download', [FamilyPortalController::class, 'downloadDocument']);
            Route::post('/{serviceUser}/concerns', [FamilyPortalController::class, 'storeConcern'])->middleware('throttle:10,60');
        });

        Route::middleware(['staff-only'])->group(function () {
            Route::prefix('organizations')->group(function () {
                Route::get('tenants', [TenantController::class, 'index']);
                Route::post('tenants', [TenantController::class, 'store']);
                Route::get('tenants/{tenant}', [TenantController::class, 'show']);
                Route::patch('tenants/{tenant}', [TenantController::class, 'update']);
                Route::patch('tenants/{tenant}/status', [TenantController::class, 'updateStatus']);
                Route::get('tenants/{tenant}/branches', [BranchController::class, 'index']);
                Route::post('tenants/{tenant}/branches', [BranchController::class, 'store']);
                Route::patch('tenants/{tenant}/branches/{branch}', [BranchController::class, 'update']);
                Route::patch('tenants/{tenant}/branches/{branch}/status', [BranchController::class, 'updateStatus']);
                Route::get('tenants/{tenant}/departments', [DepartmentController::class, 'index']);
                Route::post('tenants/{tenant}/departments', [DepartmentController::class, 'store']);
            });

            Route::get('/audit-log', [AuditLogController::class, 'index']);
            Route::get('/audit-log/record-types', [AuditLogController::class, 'recordTypes']);
            Route::get('/audit-log/{auditLog}', [AuditLogController::class, 'show']);

            Route::prefix('service-users')->group(function () {
                // Open to all staff so a carer can pick a client when
                // reporting an incident, but narrowed to the clients they
                // look after for anyone without SERVICE_USERS (see index()).
                Route::get('/', [ServiceUserController::class, 'index']);
            });

            // Clients' records. Carers work from their own visits instead.
            Route::middleware('access:SERVICE_USERS')->prefix('service-users')->group(function () {
                Route::post('/', [ServiceUserController::class, 'store']);
                Route::get('/{serviceUser}', [ServiceUserController::class, 'show']);
                Route::patch('/{serviceUser}', [ServiceUserController::class, 'update']);
                Route::delete('/{serviceUser}', [ServiceUserController::class, 'destroy']);
                Route::patch('/{serviceUser}/deactivate', [ServiceUserController::class, 'deactivate']);
                Route::patch('/{serviceUser}/reactivate', [ServiceUserController::class, 'reactivate']);

                Route::get('/{serviceUser}/photo', [ServiceUserPhotoController::class, 'show']);
                Route::post('/{serviceUser}/photo', [ServiceUserPhotoController::class, 'store']);
                Route::delete('/{serviceUser}/photo', [ServiceUserPhotoController::class, 'destroy']);

                Route::get('/{serviceUser}/contacts', [ServiceUserContactController::class, 'index']);
                Route::post('/{serviceUser}/contacts', [ServiceUserContactController::class, 'store']);
                Route::patch('/{serviceUser}/contacts/{contact}', [ServiceUserContactController::class, 'update']);
                Route::delete('/{serviceUser}/contacts/{contact}', [ServiceUserContactController::class, 'destroy']);
                Route::post('/{serviceUser}/contacts/{contact}/grant-portal-access', [ServiceUserContactController::class, 'grantPortalAccess']);

                Route::get('/{serviceUser}/care-plans', [CarePlanController::class, 'index']);
                Route::get('/{serviceUser}/care-pathway', [CarePlanController::class, 'pathway']);
                Route::post('/{serviceUser}/care-plans', [CarePlanController::class, 'store']);

                Route::get('/{serviceUser}/assessment-responses', [AssessmentResponseController::class, 'index']);
                Route::post('/{serviceUser}/assessment-responses', [AssessmentResponseController::class, 'store']);

                Route::get('/{serviceUser}/documents', [DocumentController::class, 'index']);
                Route::post('/{serviceUser}/documents', [DocumentController::class, 'store']);

                Route::get('/{serviceUser}/care-notes', [CareNoteController::class, 'index']);
                Route::post('/{serviceUser}/care-notes', [CareNoteController::class, 'store']);

                Route::get('/{serviceUser}/risk-assessments', [RiskAssessmentController::class, 'index']);
                Route::post('/{serviceUser}/risk-assessments', [RiskAssessmentController::class, 'store']);

                // The client's calendar. Booking and changing visits stays under /visits.
                Route::get('/{serviceUser}/visits', [ServiceUserVisitController::class, 'index']);
                Route::get('/{serviceUser}/visits/calendar', [ServiceUserVisitController::class, 'calendar']);

                Route::get('/{serviceUser}/medical-history', [MedicalHistoryController::class, 'index']);
                Route::post('/{serviceUser}/medical-history', [MedicalHistoryController::class, 'store']);
                Route::post('/{serviceUser}/medical-history/review', [MedicalHistoryController::class, 'review']);

                Route::get('/{serviceUser}/medications', [MedicationController::class, 'index']);
                Route::post('/{serviceUser}/medications', [MedicationController::class, 'store']);
                Route::get('/{serviceUser}/medication-events', [MedicationEventController::class, 'index']);

                Route::get('/{serviceUser}/observations', [ObservationController::class, 'index']);
                Route::post('/{serviceUser}/observations', [ObservationController::class, 'store']);

                Route::get('/{serviceUser}/clinical-alerts', [ClinicalAlertController::class, 'index']);

                Route::get('/{serviceUser}/consent-records', [ConsentController::class, 'consentIndex']);
                Route::post('/{serviceUser}/consent-records', [ConsentController::class, 'consentStore']);
                Route::get('/{serviceUser}/mca-assessments', [ConsentController::class, 'mcaIndex']);
                Route::post('/{serviceUser}/mca-assessments', [ConsentController::class, 'mcaStore']);
            });

            Route::middleware('access:SERVICE_USERS')->group(function () {
                Route::get('/care-plans/{carePlan}', [CarePlanController::class, 'show']);

                Route::prefix('risk-assessments/{riskAssessment}')->group(function () {
                    Route::get('/', [RiskAssessmentController::class, 'show']);
                    Route::patch('/', [RiskAssessmentController::class, 'update']);
                    Route::patch('/archive', [RiskAssessmentController::class, 'archive']);
                    Route::patch('/restore', [RiskAssessmentController::class, 'restore']);
                    Route::get('/versions', [RiskAssessmentController::class, 'versions']);
                    Route::get('/pdf', [RiskAssessmentController::class, 'pdf']);
                });

                // Throttled: each lookup is a call to an outside service, and may be charged for.
                Route::middleware('throttle:60,1')->prefix('address-lookup')->group(function () {
                    Route::get('/postcode', [AddressLookupController::class, 'postcode']);
                    Route::get('/search', [AddressLookupController::class, 'search']);
                    Route::get('/nearest', [AddressLookupController::class, 'nearest']);
                });

                Route::get('/assessment-templates', [AssessmentTemplateController::class, 'index']);
                Route::post('/assessment-templates', [AssessmentTemplateController::class, 'store']);
                Route::get('/assessment-responses/{assessmentResponse}', [AssessmentResponseController::class, 'show']);
                Route::patch('/assessment-responses/{assessmentResponse}', [AssessmentResponseController::class, 'update']);
                Route::patch('/assessment-responses/{assessmentResponse}/archive', [AssessmentResponseController::class, 'archive']);

                Route::get('/care-notes/{careNote}/audio', [CareNoteController::class, 'audio']);
                Route::delete('/care-notes/{careNote}', [CareNoteController::class, 'destroy']);

                Route::patch('/medical-history/{medicalHistoryEntry}', [MedicalHistoryController::class, 'update']);
                Route::delete('/medical-history/{medicalHistoryEntry}', [MedicalHistoryController::class, 'destroy']);

                // dm+d lookup for the medication form; static, so before /{medication}.
                Route::get('/medicines/search', [MedicineSearchController::class, 'index']);

                Route::prefix('medications')->group(function () {
                    Route::get('/{medication}', [MedicationController::class, 'show']);
                    Route::patch('/{medication}', [MedicationController::class, 'update']);
                    Route::patch('/{medication}/archive', [MedicationController::class, 'archive']);
                    Route::get('/{medication}/administrations', [MedicationAdministrationController::class, 'index']);
                    Route::post('/{medication}/administrations', [MedicationAdministrationController::class, 'store']);
                });

                Route::get('/observations/{observation}', [ObservationController::class, 'show']);
                Route::patch('/observations/{observation}', [ObservationController::class, 'update']);
                Route::patch('/observations/{observation}/archive', [ObservationController::class, 'archive']);

                Route::post('/clinical-alerts/{alert}/acknowledge', [ClinicalAlertController::class, 'acknowledge']);

                Route::patch('/consent-records/{consentRecord}', [ConsentController::class, 'consentUpdate']);
                Route::delete('/consent-records/{consentRecord}', [ConsentController::class, 'consentDestroy']);
                Route::patch('/mca-assessments/{mcaAssessment}', [ConsentController::class, 'mcaUpdate']);
                Route::delete('/mca-assessments/{mcaAssessment}', [ConsentController::class, 'mcaDestroy']);
            });

            // Client and staff documents both download and delete through
            // these, so DocumentController checks access by what it belongs to.
            Route::get('/documents/{document}/download', [DocumentController::class, 'download']);
            Route::get('/documents/{document}/view', [DocumentController::class, 'view']);
            Route::delete('/documents/{document}', [DocumentController::class, 'destroy']);

            Route::prefix('incidents')->group(function () {
                Route::get('/', [IncidentController::class, 'index']);
                Route::post('/', [IncidentController::class, 'store']);
                Route::get('/{incident}', [IncidentController::class, 'show']);
                Route::patch('/{incident}', [IncidentController::class, 'update']);
                Route::patch('/{incident}/archive', [IncidentController::class, 'archive']);
            });

            Route::prefix('data-maintenance')->group(function () {
                Route::get('/checks', [DataMaintenanceController::class, 'checks']);
                Route::get('/exports', [DataMaintenanceController::class, 'exportList']);
                Route::get('/exports/{dataset}', [DataMaintenanceController::class, 'export']);
            });

            Route::prefix('complaints')->group(function () {
                Route::get('/', [ComplaintController::class, 'index']);
                Route::post('/', [ComplaintController::class, 'store']);
                Route::get('/{complaint}', [ComplaintController::class, 'show']);
                Route::patch('/{complaint}', [ComplaintController::class, 'update']);
            });

            Route::prefix('spot-checks')->group(function () {
                Route::get('/', [SpotCheckController::class, 'index']);
                Route::post('/', [SpotCheckController::class, 'store']);
                Route::get('/{spotCheck}', [SpotCheckController::class, 'show']);
                Route::patch('/{spotCheck}', [SpotCheckController::class, 'update']);
            });

            Route::prefix('safeguarding-cases')->group(function () {
                Route::get('/', [SafeguardingCaseController::class, 'index']);
                Route::post('/', [SafeguardingCaseController::class, 'store']);
                Route::get('/{safeguardingCase}', [SafeguardingCaseController::class, 'show']);
                Route::patch('/{safeguardingCase}', [SafeguardingCaseController::class, 'update']);
            });

            Route::prefix('staff')->group(function () {
                Route::get('/', [StaffController::class, 'index']);
                Route::post('/', [StaffController::class, 'store']);
                Route::get('/{staff}', [StaffController::class, 'show']);
                Route::patch('/{staff}', [StaffController::class, 'update']);
                Route::delete('/{staff}', [StaffController::class, 'destroy']);
                Route::patch('/{staff}/deactivate', [StaffController::class, 'deactivate']);
                Route::patch('/{staff}/reactivate', [StaffController::class, 'reactivate']);

                Route::get('/{staff}/documents', [StaffDocumentController::class, 'index']);
                Route::post('/{staff}/documents', [StaffDocumentController::class, 'store']);
            });

            Route::prefix('user-roles')->group(function () {
                Route::get('/', [UserRoleController::class, 'index']);
                Route::post('/', [UserRoleController::class, 'store']);
                Route::patch('/{user}', [UserRoleController::class, 'update']);
                Route::delete('/{user}', [UserRoleController::class, 'destroy']);
                Route::patch('/{user}/deactivate', [UserRoleController::class, 'deactivate']);
                Route::patch('/{user}/reactivate', [UserRoleController::class, 'reactivate']);
            });

            Route::prefix('funders')->group(function () {
                Route::get('/', [FunderController::class, 'index']);
                Route::post('/', [FunderController::class, 'store']);
                Route::get('/{funder}', [FunderController::class, 'show']);
                Route::patch('/{funder}', [FunderController::class, 'update']);
            });

            Route::prefix('invoices')->group(function () {
                Route::get('/', [InvoiceController::class, 'index']);
                Route::post('/generate', [InvoiceController::class, 'generate']);
                Route::get('/{invoice}', [InvoiceController::class, 'show']);
                Route::patch('/{invoice}', [InvoiceController::class, 'update']);
            });

            Route::prefix('pay-periods')->group(function () {
                Route::get('/', [PayPeriodController::class, 'index']);
                Route::post('/', [PayPeriodController::class, 'store']);
                Route::get('/{payPeriod}', [PayPeriodController::class, 'show']);
                Route::post('/{payPeriod}/generate-payslips', [PayPeriodController::class, 'generatePayslips']);
            });

            Route::prefix('payslips')->group(function () {
                Route::get('/', [PayslipController::class, 'index']);
                Route::get('/{payslip}', [PayslipController::class, 'show']);
                Route::patch('/{payslip}', [PayslipController::class, 'update']);
            });

            Route::prefix('leave-requests')->group(function () {
                Route::get('/', [LeaveRequestController::class, 'index']);
                Route::post('/', [LeaveRequestController::class, 'store']);
                Route::patch('/{leaveRequest}', [LeaveRequestController::class, 'update']);
            });

            Route::prefix('training-courses')->group(function () {
                Route::get('/', [TrainingCourseController::class, 'index']);
                Route::post('/', [TrainingCourseController::class, 'store']);
            });

            Route::prefix('training-records')->group(function () {
                Route::get('/', [TrainingRecordController::class, 'index']);
                Route::post('/', [TrainingRecordController::class, 'store']);
            });

            Route::get('/visits/route', [RouteController::class, 'show']);
            Route::prefix('visits')->group(function () {
                Route::get('/', [VisitController::class, 'index']);
                Route::post('/', [VisitController::class, 'store']);
                // Static path, so it must come before /{visit}.
                Route::get('/schedule', [VisitController::class, 'schedule']);
                Route::get('/{visit}', [VisitController::class, 'show']);
                Route::patch('/{visit}', [VisitController::class, 'update']);
                Route::post('/{visit}/cancel', [VisitCancellationController::class, 'store']);
                Route::post('/{visit}/check-in', [VisitCheckInController::class, 'checkIn']);
                Route::post('/{visit}/check-out', [VisitCheckInController::class, 'checkOut']);
                // Office-issued, for a carer at the home who can't check in or out there.
                Route::post('/{visit}/override-codes', [VisitOverrideCodeController::class, 'store'])->middleware('throttle:20,1');
            });

            Route::prefix('carer-locations')->group(function () {
                Route::post('/', [CarerLocationController::class, 'store']);
                Route::get('/live', [CarerLocationController::class, 'live']);
            });

            Route::prefix('duty-periods')->group(function () {
                Route::get('/current', [DutyPeriodController::class, 'current']);
                // Static path must be declared before the {dutyPeriod} routes below.
                Route::get('/open', [DutyPeriodController::class, 'open']);
                Route::post('/', [DutyPeriodController::class, 'store']);
                Route::post('/{dutyPeriod}/check-out', [DutyPeriodController::class, 'checkOut']);
                Route::post('/{dutyPeriod}/force-close', [DutyPeriodController::class, 'forceClose']);
            });

            Route::prefix('shifts')->group(function () {
                Route::get('/', [ShiftController::class, 'index']);
                Route::post('/', [ShiftController::class, 'store']);
                Route::get('/{shift}', [ShiftController::class, 'show']);
                Route::patch('/{shift}', [ShiftController::class, 'update']);
            });

            Route::prefix('announcements')->group(function () {
                Route::get('/', [AnnouncementController::class, 'index']);
                Route::post('/', [AnnouncementController::class, 'store']);
                Route::patch('/{announcement}/pin', [AnnouncementController::class, 'pin']);
            });

            Route::get('/today', [TodayController::class, 'index']);
            Route::get('/today/service-users/{serviceUser}/snapshot', [TodayController::class, 'snapshot']);
            Route::get('/operations-dashboard', [OperationsDashboardController::class, 'summary']);

            Route::get('/reports/generate', [ReportGeneratorController::class, 'generate']);

            Route::prefix('compliance-requirements')->group(function () {
                Route::get('/', [ComplianceRequirementController::class, 'index']);
                Route::post('/', [ComplianceRequirementController::class, 'store']);
                Route::get('/{complianceRequirement}', [ComplianceRequirementController::class, 'show']);
                Route::patch('/{complianceRequirement}', [ComplianceRequirementController::class, 'update']);
                Route::delete('/{complianceRequirement}', [ComplianceRequirementController::class, 'destroy']);
                Route::get('/{complianceRequirement}/documents', [ComplianceDocumentController::class, 'index']);
                Route::post('/{complianceRequirement}/documents', [ComplianceDocumentController::class, 'store']);
            });
        });
    });
});
