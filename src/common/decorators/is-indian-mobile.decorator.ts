import {
  registerDecorator,
  ValidationOptions,
  ValidationArguments,
} from 'class-validator';
import { isIndianMobile } from '../utils/indian-mobile-validator';

export function IsIndianMobile(validationOptions?: ValidationOptions) {
  return function (object: Object, propertyName: string) {
    registerDecorator({
      name: 'isIndianMobile',
      target: object.constructor,
      propertyName: propertyName,
      options: {
        message: '$property must be a valid 10-digit Indian mobile number starting with 6, 7, 8, or 9',
        ...validationOptions,
      },
      validator: {
        validate(value: any, _args: ValidationArguments) {
          if (value === null || value === undefined || value === '') {
            return true; // Optional by default; pair with @IsNotEmpty() if required
          }
          return typeof value === 'string' && isIndianMobile(value);
        },
      },
    });
  };
}
