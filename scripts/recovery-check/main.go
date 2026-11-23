// Standalone offline verifier. Build with GOOS=linux CGO_ENABLED=0.
// Inputs and plaintext outputs must be in /scratch tmpfs, never a host mount.
package main

import (
	"bytes"
	"crypto/aes"
	"crypto/cipher"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"reflect"
	"regexp"
	"strings"
)

const database = "researcher_independent_verify"

var stage = "portable recovery package"
var identity []byte

func require(ok bool) {
	if !ok {
		panic("verification failed")
	}
}
func run(input []byte, name string, args ...string) []byte {
	c := exec.Command(name, args...)
	c.Stdin = bytes.NewReader(input)
	// Capture errors without logging SQL, private metadata or credentials.
	var stderr bytes.Buffer
	c.Stderr = &stderr
	out, err := c.Output()
	require(err == nil)
	return bytes.TrimSpace(out)
}
func sql(q string) []byte {
	return run([]byte(q), "psql", "-X", "-qAt", "-v", "ON_ERROR_STOP=1", "-U", "supabase_admin", "-d", database)
}
func decrypt(name string) []byte {
	require(filepath.Base(name) == name)
	return run(identity, "/usr/local/bin/age", "-d", "-i", "-", "/scratch/cipher/"+name)
}
func main() {
	defer func() {
		if recover() != nil {
			fmt.Println("FAIL at " + stage + "; sensitive diagnostics suppressed.")
			os.Exit(1)
		}
	}()
	raw, err := os.ReadFile("/scratch/recovery.json")
	require(err == nil)
	var recovery struct {
		Format   string `json:"format"`
		Version  int    `json:"version"`
		Project  string `json:"project"`
		Backup   string `json:"backup"`
		Identity string `json:"ageIdentityBase64"`
		Zotero   string `json:"zoteroKeyBase64"`
	}
	require(json.Unmarshal(raw, &recovery) == nil)
	require(recovery.Format == "researcher-portable-recovery" && recovery.Version == 1 && recovery.Project == "bqldjuamliwqbuzdgtil" && recovery.Backup == "development-20261117T021906Z")
	identity, err = base64.StdEncoding.DecodeString(recovery.Identity)
	require(err == nil)
	key, err := base64.StdEncoding.DecodeString(recovery.Zotero)
	require(err == nil && len(key) == 32)
	defer clear(identity)
	defer clear(key)
	defer clear(raw)
	fmt.Println("PASS: portable package decrypted in Linux without DPAPI or Windows profile access.")

	stage = "encrypted file integrity"
	sums, err := os.ReadFile("/scratch/cipher/SHA256SUMS.txt")
	require(err == nil)
	count := 0
	for _, line := range strings.Split(strings.TrimSpace(string(sums)), "\n") {
		fields := strings.Fields(line)
		require(len(fields) == 2)
		name := strings.TrimPrefix(fields[1], "*")
		require(filepath.Base(name) == name && strings.HasSuffix(name, ".age"))
		data, err := os.ReadFile("/scratch/cipher/" + name)
		require(err == nil)
		hash := sha256.Sum256(data)
		require(hex.EncodeToString(hash[:]) == strings.ToLower(fields[0]))
		count++
	}
	require(count == 5)
	fmt.Println("PASS: all five encrypted backup checksums match.")
	stage = "manifest authentication"
	var manifest map[string]interface{}
	require(json.Unmarshal(decrypt("database-manifest.json.age"), &manifest) == nil)
	var storage struct {
		Project string `json:"project"`
		Objects []struct {
			Archive string `json:"archive"`
			Hash    string `json:"sourceSha256"`
		} `json:"objects"`
	}
	require(json.Unmarshal(decrypt("storage-manifest.json.age"), &storage) == nil)
	require(manifest["project"] == recovery.Project && storage.Project == recovery.Project)
	tables, ok := manifest["tables"].(map[string]interface{})
	require(ok)

	stage = "database archive authentication"
	// Stream only to memory-backed /scratch; no plaintext host artifacts.
	c := exec.Command("/usr/local/bin/age", "-d", "-i", "-", "-o", "/scratch/database.dump", "/scratch/cipher/database.dump.age")
	c.Stdin = bytes.NewReader(identity)
	require(c.Run() == nil)
	toc := string(run(nil, "pg_restore", "--list", "/scratch/database.dump"))
	for name := range tables {
		parts := strings.SplitN(name, ".", 2)
		require(len(parts) == 2)
		require(strings.Contains(toc, "TABLE DATA "+parts[0]+" "+parts[1]+" "))
	}
	stage = "isolated database provisioning"
	run(nil, "createdb", "-U", "supabase_admin", "-T", "template0", database)
	if strings.Contains(toc, "SCHEMA - public ") {
		sql("drop schema public;")
	}
	extensions, ok := manifest["extensions"].(map[string]interface{})
	require(ok)
	validName := regexp.MustCompile(`^[a-z][a-z0-9_-]*$`)
	for name, item := range extensions {
		if name == "plpgsql" {
			continue
		}
		ext, ok := item.(map[string]interface{})
		require(ok)
		schema, ok := ext["schema"].(string)
		require(ok && validName.MatchString(schema) && validName.MatchString(name))
		require(schema != "auth" && schema != "storage" && schema != "supabase_migrations")
		sql(fmt.Sprintf(`create schema if not exists "%s"; create extension if not exists "%s" with schema "%s";`, schema, name, schema))
	}
	stage = "transactional database restore"
	run(nil, "pg_restore", "--exit-on-error", "--single-transaction", "-U", "supabase_admin", "-d", database, "/scratch/database.dump")
	stage = "database Auth ledger and RLS comparison"
	result := sql(`select json_build_object(
 'authWithPassword',(select count(*) from auth.users where length(encrypted_password)>0),
 'migrations',(select json_agg(version order by version) from supabase_migrations.schema_migrations),
 'tables',(select coalesce(jsonb_object_agg(n.nspname||'.'||c.relname,((xpath('/table/row/n/text()',query_to_xml(format('select count(*) as n from %I.%I',n.nspname,c.relname),true,false,'')))[1]::text)::bigint),'{}') from pg_class c join pg_namespace n on n.oid=c.relnamespace where c.relkind in ('r','p') and n.nspname in ('public','auth','storage','supabase_migrations')),
 'rls',(select coalesce(jsonb_object_agg(n.nspname||'.'||c.relname,c.relrowsecurity),'{}') from pg_class c join pg_namespace n on n.oid=c.relnamespace where c.relkind in ('r','p') and n.nspname in ('public','auth','storage','supabase_migrations')),
 'anonymousLibraryAccess',has_table_privilege('anon','public.saved_papers','select'),
 'authenticatedZoteroAccess',has_table_privilege('authenticated','public.external_integrations','select')
 );`)
	var restored map[string]interface{}
	require(json.Unmarshal(result, &restored) == nil)
	for _, name := range []string{"authWithPassword", "migrations", "tables", "rls"} {
		require(reflect.DeepEqual(restored[name], manifest[name]))
	}
	require(restored["anonymousLibraryAccess"] == false && restored["authenticatedZoteroAccess"] == false)
	fmt.Printf("PASS: %d table counts and RLS flags match; Auth users %v, identities %v, migration entries %d.\n", len(tables), tables["auth.users"], tables["auth.identities"], len(restored["migrations"].([]interface{})))
	fmt.Println("PASS: Auth password-record count and sensitive table grants match expected protections.")
	if expected, present := manifest["fingerprints"]; present {
		stage = "restored full-table content fingerprints"
		query, err := os.ReadFile("/scratch/fingerprints.sql")
		require(err == nil)
		var actual interface{}
		require(json.Unmarshal(sql("select json_agg(r) from ("+strings.TrimSuffix(strings.TrimSpace(string(query)), ";")+") r;"), &actual) == nil)
		require(reflect.DeepEqual(actual, expected))
		fmt.Println("PASS: all restored full-table SHA-256 fingerprints match the stable export snapshot.")
	}

	stage = "extension comparison"
	var actualExtensions map[string]interface{}
	require(json.Unmarshal(sql(`select jsonb_object_agg(e.extname,jsonb_build_object('version',e.extversion,'schema',n.nspname)) from pg_extension e join pg_namespace n on n.oid=e.extnamespace;`), &actualExtensions) == nil)
	require(reflect.DeepEqual(actualExtensions, extensions))
	fmt.Printf("PASS: %d extension versions and namespaces match.\n", len(extensions))

	stage = "Storage payload recovery"
	require(len(storage.Objects) == 2)
	for _, object := range storage.Objects {
		require(regexp.MustCompile(`^storage-object-[12]\.age$`).MatchString(object.Archive))
		// Preserve exact bytes; run() trims output and must not be used for payloads.
		c := exec.Command("/usr/local/bin/age", "-d", "-i", "-", "/scratch/cipher/"+object.Archive)
		c.Stdin = bytes.NewReader(identity)
		payload, err := c.Output()
		require(err == nil)
		digest := sha256.Sum256(payload)
		require(hex.EncodeToString(digest[:]) == object.Hash)
		clear(payload)
	}
	fmt.Println("PASS: both independently decrypted Storage payloads match original SHA-256 hashes.")
	stage = "Zotero key and ciphertext authentication"
	var integrations []struct {
		Owner  string `json:"owner"`
		Sealed string `json:"sealed"`
	}
	require(json.Unmarshal(sql(`select coalesce(json_agg(json_build_object('owner',user_id,'sealed',ciphertext)),'[]') from public.external_integrations where provider='zotero';`), &integrations) == nil)
	require(len(integrations) == 1)
	block, err := aes.NewCipher(key)
	require(err == nil)
	gcm, err := cipher.NewGCM(block)
	require(err == nil)
	for _, integration := range integrations {
		box, err := base64.StdEncoding.DecodeString(integration.Sealed)
		require(err == nil && len(box) >= 28)
		plaintext, err := gcm.Open(nil, box[:12], box[12:], []byte(integration.Owner))
		require(err == nil && len(plaintext) > 0)
		clear(plaintext)
		clear(box)
	}
	fmt.Println("PASS: restored Zotero ciphertext decrypted with the portable package key; no external request.")
	fmt.Println("INDEPENDENT RECOVERY PASSED. Auth sign-in and Storage service API tests remain unverified.")
}
