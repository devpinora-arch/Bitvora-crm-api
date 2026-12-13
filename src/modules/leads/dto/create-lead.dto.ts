import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsEnum,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  Min,
  Max,
  ValidateIf,
} from 'class-validator';
import { LeadPriority, LeadSource, LeadStatus } from '../../../common/enums';

export class CreateLeadDto {
  // Legacy / Direct Business ID linkage
  @ApiPropertyOptional({ example: '123e4567-e89b-12d3-a456-426614174000' })
  @ValidateIf((o) => !o.businessName)
  @IsUUID('4', { message: 'Business ID must be a valid UUID' })
  @IsNotEmpty({ message: 'Either businessId or businessName is required' })
  businessId?: string;

  // SECTION A — BUSINESS INFORMATION
  @ApiPropertyOptional({ description: 'Business Name', example: 'Apex Dental Care', maxLength: 200 })
  @ValidateIf((o) => !o.businessId)
  @IsString()
  @IsNotEmpty({ message: 'Business Name is required' })
  @MaxLength(200, { message: 'Business Name must not exceed 200 characters' })
  businessName?: string;

  @ApiPropertyOptional({ description: 'Business Description', example: 'Comprehensive multi-specialty dental clinic' })
  @IsString()
  @IsOptional()
  businessDescription?: string;

  @ApiPropertyOptional({ description: 'Business Website URL', example: 'https://apexdentalcare.in' })
  @IsString()
  @IsOptional()
  @Matches(/^(https?:\/\/)?([\da-z\.-]+)\.([a-z\.]{2,6})([\/\w \.-]*)*\/?$/i, {
    message: 'Business Website must be a valid HTTP or HTTPS URL',
  })
  businessWebsite?: string;

  @ApiPropertyOptional({ description: 'Google Business Profile URL', example: 'https://maps.google.com/?cid=12345' })
  @IsString()
  @IsOptional()
  @Matches(/^(https?:\/\/)?([\da-z\.-]+)\.([a-z\.]{2,6})([\/\w \.-]*)*\/?$/i, {
    message: 'Google Business Profile URL must be a valid URL',
  })
  googleBusinessProfileUrl?: string;

  @ApiPropertyOptional({ description: 'Business Type', example: 'Sole Proprietorship / Clinic' })
  @IsString()
  @IsOptional()
  businessType?: string;

  // SECTION B — CONTACT INFORMATION
  @ApiPropertyOptional({ description: 'Contact Person Name', example: 'Dr. Ramesh Sharma' })
  @IsString()
  @IsOptional()
  contactPersonName?: string;

  @ApiPropertyOptional({ description: 'Designation', example: 'Chief Medical Officer' })
  @IsString()
  @IsOptional()
  designation?: string;

  @ApiPropertyOptional({ description: 'Primary Mobile Number', example: '+91 98200 12345' })
  @IsString()
  @IsOptional()
  @Matches(/^(\+91[\-\s]?)?[6-9]\d{9}$|^(\+?[0-9\s\-\(\)]{7,20})$/, {
    message: 'Primary Mobile Number must be a valid phone number',
  })
  primaryMobileNumber?: string;

  @ApiPropertyOptional({ description: 'Alternative Mobile Number', example: '+91 98200 54321' })
  @IsString()
  @IsOptional()
  @Matches(/^(\+91[\-\s]?)?[6-9]\d{9}$|^(\+?[0-9\s\-\(\)]{7,20})$/, {
    message: 'Alternative Mobile Number must be a valid phone number',
  })
  alternativeMobileNumber?: string;

  @ApiPropertyOptional({ description: 'Email Address', example: 'dr.ramesh@apexdentalcare.in' })
  @IsString()
  @IsOptional()
  @Matches(/^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/, {
    message: 'Email Address must be a valid email address format',
  })
  emailAddress?: string;

  @ApiPropertyOptional({ description: 'WhatsApp Number', example: '+91 98200 12345' })
  @IsString()
  @IsOptional()
  @Matches(/^(\+91[\-\s]?)?[6-9]\d{9}$|^(\+?[0-9\s\-\(\)]{7,20})$/, {
    message: 'WhatsApp Number must be a valid phone number',
  })
  whatsappNumber?: string;

  @ApiPropertyOptional({ description: 'Landline Number', example: '080-25531234' })
  @IsString()
  @IsOptional()
  @Matches(/^[0-9\s\-\(\)]{6,20}$/, {
    message: 'Landline Number must be a valid format',
  })
  landlineNumber?: string;

  // SECTION C — BUSINESS LOCATION
  @ApiPropertyOptional({ description: 'Address Line 1', example: 'Suite 402, Prestige Meridian' })
  @IsString()
  @IsOptional()
  addressLine1?: string;

  @ApiPropertyOptional({ description: 'Address Line 2', example: 'MG Road' })
  @IsString()
  @IsOptional()
  addressLine2?: string;

  @ApiPropertyOptional({ description: 'Area / Locality', example: 'Koramangala 4th Block' })
  @IsString()
  @IsOptional()
  areaLocality?: string;

  @ApiPropertyOptional({ description: 'City', example: 'Bengaluru' })
  @IsString()
  @IsOptional()
  city?: string;

  @ApiPropertyOptional({ description: 'District', example: 'Bengaluru Urban' })
  @IsString()
  @IsOptional()
  district?: string;

  @ApiPropertyOptional({ description: 'State', example: 'Karnataka' })
  @IsString()
  @IsOptional()
  state?: string;

  @ApiPropertyOptional({ description: 'Pincode (Indian 6-digit PIN)', example: '560034' })
  @ValidateIf((o) => !o.businessId)
  @IsString()
  @IsNotEmpty({ message: 'Pincode is required for manual lead creation' })
  @Matches(/^[1-9][0-9]{5}$/, { message: 'Pincode must be a valid 6-digit Indian PIN code' })
  pincode?: string;

  @ApiPropertyOptional({ description: 'Country', example: 'India', default: 'India' })
  @IsString()
  @IsOptional()
  country?: string = 'India';

  @ApiPropertyOptional({ description: 'Latitude', example: 12.9352 })
  @IsNumber()
  @IsOptional()
  latitude?: number;

  @ApiPropertyOptional({ description: 'Longitude', example: 77.6245 })
  @IsNumber()
  @IsOptional()
  longitude?: number;

  // SECTION D — COMMERCIAL CATEGORY & NICHE
  @ApiPropertyOptional({ description: 'Commercial Category Master UUID', example: '123e4567-e89b-12d3-a456-426614174000' })
  @ValidateIf((o) => !o.businessId)
  @IsUUID('4', { message: 'Commercial Category ID must be a valid UUID' })
  @IsNotEmpty({ message: 'Commercial Category is required' })
  commercialCategoryId?: string;

  @ApiPropertyOptional({ description: 'Commercial Niche Master UUID', example: '123e4567-e89b-12d3-a456-426614174000' })
  @IsUUID('4', { message: 'Commercial Niche ID must be a valid UUID' })
  @IsOptional()
  commercialNicheId?: string;

  // SECTION E — LEAD MANAGEMENT
  @ApiPropertyOptional({ enum: LeadSource, default: LeadSource.MANUAL, readOnly: true })
  @IsEnum(LeadSource)
  @IsOptional()
  source?: LeadSource = LeadSource.MANUAL;

  @ApiPropertyOptional({ enum: LeadStatus, default: LeadStatus.NEW })
  @IsEnum(LeadStatus)
  @IsOptional()
  status?: LeadStatus = LeadStatus.NEW;

  @ApiPropertyOptional({ example: 80 })
  @IsNumber()
  @Min(0)
  @Max(100)
  @IsOptional()
  score?: number = 75;

  @ApiPropertyOptional({ enum: LeadPriority, default: LeadPriority.LOW })
  @IsEnum(LeadPriority)
  @IsOptional()
  priority?: LeadPriority = LeadPriority.LOW;

  @ApiPropertyOptional({ description: 'Assigned User UUID', example: '123e4567-e89b-12d3-a456-426614174000' })
  @IsUUID('4', { message: 'Assigned To must be a valid User UUID' })
  @IsOptional()
  assignedTo?: string;

  @ApiPropertyOptional({ example: '123e4567-e89b-12d3-a456-426614174000' })
  @IsUUID('4')
  @IsOptional()
  sourceSearchId?: string;

  @ApiPropertyOptional({ description: 'Lead Notes', example: 'Owner requested info on Google Local Service Ads' })
  @IsString()
  @IsOptional()
  leadNotes?: string;

  @ApiPropertyOptional({ description: 'Confirm creation despite duplicate warning', default: false })
  @IsBoolean()
  @IsOptional()
  confirmDuplicate?: boolean = false;
}
