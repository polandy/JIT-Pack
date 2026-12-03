package api

import (
	"crypto/aes"
	"crypto/cipher"
	"crypto/hkdf"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"errors"
	"strings"
)

// sealedIDPPrefix marks a sealed IdP refresh token; a value without it is a row written before sealing existed.
const sealedIDPPrefix = "enc1:"

// idpSealInfo separates this key from anything else ever derived from the session secret.
const idpSealInfo = "jitpack idp refresh token v1"

// errIDPSealUnreadable is a stored token that will not open: a changed session secret or a damaged row.
var errIDPSealUnreadable = errors.New("stored IdP refresh token is unreadable")

// idpSealer encrypts the IdP refresh token at rest with AES-GCM under a key derived from the session secret.
type idpSealer struct{ aead cipher.AEAD }

func newIDPSealer(secret []byte) (*idpSealer, error) {
	key, err := hkdf.Key(sha256.New, secret, nil, idpSealInfo, 32)
	if err != nil {
		return nil, err
	}
	block, err := aes.NewCipher(key)
	if err != nil {
		return nil, err
	}
	aead, err := cipher.NewGCM(block)
	if err != nil {
		return nil, err
	}
	return &idpSealer{aead: aead}, nil
}

// seal encrypts plain under a fresh nonce; the empty value, meaning no token, stays empty.
func (s *idpSealer) seal(plain string) string {
	if plain == "" {
		return ""
	}
	nonce := make([]byte, s.aead.NonceSize())
	rand.Read(nonce) // crypto/rand.Read never fails on supported platforms
	sealed := s.aead.Seal(nonce, nonce, []byte(plain), nil)
	return sealedIDPPrefix + base64.RawStdEncoding.EncodeToString(sealed)
}

// open returns the plaintext of a sealed value, and a legacy unsealed one as it is.
func (s *idpSealer) open(stored string) (string, error) {
	enc, ok := strings.CutPrefix(stored, sealedIDPPrefix)
	if !ok {
		return stored, nil
	}
	raw, err := base64.RawStdEncoding.DecodeString(enc)
	if err != nil || len(raw) < s.aead.NonceSize() {
		return "", errIDPSealUnreadable
	}
	nonce, ct := raw[:s.aead.NonceSize()], raw[s.aead.NonceSize():]
	plain, err := s.aead.Open(nil, nonce, ct, nil)
	if err != nil {
		return "", errIDPSealUnreadable
	}
	return string(plain), nil
}
