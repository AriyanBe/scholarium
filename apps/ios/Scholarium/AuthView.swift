import SwiftUI
import AuthenticationServices
import CryptoKit
import Security

struct AuthView: View {
    @Environment(AppStore.self) private var store
    @State private var email = ""
    @State private var password = ""
    @State private var notice = ""
    @State private var busy = false
    @State private var nonce = ""
    var body: some View {
        NavigationStack { Form {
            Section {
                Image("ScholariumWordmark").resizable().scaledToFit().frame(maxWidth: 190)
                    .accessibilityLabel("Scholarium").accessibilityAddTraits(.isHeader)
                Text("Discovery belongs to everyone.").foregroundStyle(.secondary)
            }
            if !Configuration.ready { Section { Text("Configure API_URL, SUPABASE_URL, and SUPABASE_ANON_KEY in the Xcode configuration to connect this build.") } }
            Section("Your permanent personal account") {
                TextField("Personal email", text: $email).textContentType(.username).keyboardType(.emailAddress).textInputAutocapitalization(.never).autocorrectionDisabled()
                SecureField("Password", text: $password).textContentType(.password)
                Button("Sign in") { perform { try await store.signIn(email: email, password: password) } }
                Button("Create account") { perform { guard password.count >= 12 else { throw AppFailure.message("Use at least 12 characters.") }; try await store.signUp(email: email, password: password); notice = "Check your email to verify your account, then sign in." } }
                Button("Reset password") { perform { try await store.reset(email: email); notice = "If your account exists, a recovery email has been sent." } }
            }.disabled(busy || !Configuration.ready)
            Section {
                SignInWithAppleButton(.signIn, onRequest: { request in
                    var bytes = [UInt8](repeating: 0, count: 32)
                    guard SecRandomCopyBytes(kSecRandomDefault, bytes.count, &bytes) == errSecSuccess else { notice = "Secure sign-in unavailable."; return }
                    nonce = bytes.map { String(format: "%02x", $0) }.joined()
                    request.requestedScopes = [.email, .fullName]
                    request.nonce = SHA256.hash(data: Data(nonce.utf8)).map { String(format: "%02x", $0) }.joined()
                }, onCompletion: { result in
                    perform { let authorization = try result.get(); guard let credential = authorization.credential as? ASAuthorizationAppleIDCredential, let data = credential.identityToken, let token = String(data: data, encoding: .utf8) else { throw AppFailure.message("Apple did not return an identity token.") }; try await store.apple(token: token, nonce: nonce) }
                }).frame(height: 48).disabled(!Configuration.ready || busy)
            }
            if busy { ProgressView() }
            if !notice.isEmpty { Text(notice).accessibilityAddTraits(.updatesFrequently) }
        }.navigationTitle("Welcome") }
    }
    private func perform(_ work: @escaping @MainActor () async throws -> Void) { busy = true; Task { defer { busy = false }; do { try await work() } catch { notice = error.localizedDescription } } }
}
