import { z } from "zod";
export declare const AuthUserSchema: z.ZodObject<{
    id: z.ZodString;
    email: z.ZodOptional<z.ZodNullable<z.ZodString>>;
    firstName: z.ZodOptional<z.ZodNullable<z.ZodString>>;
    lastName: z.ZodOptional<z.ZodNullable<z.ZodString>>;
    profileImageUrl: z.ZodOptional<z.ZodNullable<z.ZodString>>;
}, "strip", z.ZodTypeAny, {
    id: string;
    email?: string | null | undefined;
    firstName?: string | null | undefined;
    lastName?: string | null | undefined;
    profileImageUrl?: string | null | undefined;
}, {
    id: string;
    email?: string | null | undefined;
    firstName?: string | null | undefined;
    lastName?: string | null | undefined;
    profileImageUrl?: string | null | undefined;
}>;
export type AuthUser = z.infer<typeof AuthUserSchema>;
export declare const GetCurrentAuthUserResponse: z.ZodObject<{
    user: z.ZodNullable<z.ZodObject<{
        id: z.ZodString;
        email: z.ZodOptional<z.ZodNullable<z.ZodString>>;
        firstName: z.ZodOptional<z.ZodNullable<z.ZodString>>;
        lastName: z.ZodOptional<z.ZodNullable<z.ZodString>>;
        profileImageUrl: z.ZodOptional<z.ZodNullable<z.ZodString>>;
    }, "strip", z.ZodTypeAny, {
        id: string;
        email?: string | null | undefined;
        firstName?: string | null | undefined;
        lastName?: string | null | undefined;
        profileImageUrl?: string | null | undefined;
    }, {
        id: string;
        email?: string | null | undefined;
        firstName?: string | null | undefined;
        lastName?: string | null | undefined;
        profileImageUrl?: string | null | undefined;
    }>>;
}, "strip", z.ZodTypeAny, {
    user: {
        id: string;
        email?: string | null | undefined;
        firstName?: string | null | undefined;
        lastName?: string | null | undefined;
        profileImageUrl?: string | null | undefined;
    } | null;
}, {
    user: {
        id: string;
        email?: string | null | undefined;
        firstName?: string | null | undefined;
        lastName?: string | null | undefined;
        profileImageUrl?: string | null | undefined;
    } | null;
}>;
export declare const ExchangeMobileAuthorizationCodeBody: z.ZodObject<{
    code: z.ZodString;
    code_verifier: z.ZodString;
    redirect_uri: z.ZodString;
    state: z.ZodString;
    nonce: z.ZodOptional<z.ZodString>;
}, "strip", z.ZodTypeAny, {
    code: string;
    code_verifier: string;
    redirect_uri: string;
    state: string;
    nonce?: string | undefined;
}, {
    code: string;
    code_verifier: string;
    redirect_uri: string;
    state: string;
    nonce?: string | undefined;
}>;
export declare const ExchangeMobileAuthorizationCodeResponse: z.ZodObject<{
    token: z.ZodString;
}, "strip", z.ZodTypeAny, {
    token: string;
}, {
    token: string;
}>;
export declare const LogoutMobileSessionResponse: z.ZodObject<{
    success: z.ZodBoolean;
}, "strip", z.ZodTypeAny, {
    success: boolean;
}, {
    success: boolean;
}>;
//# sourceMappingURL=auth.d.ts.map